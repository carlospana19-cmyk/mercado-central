#ifndef SPHERE_CV_HOST_TEST
#include <jni.h>
#endif
#include <cstdio>
#include <new>
#include <stdexcept>
#include <opencv2/opencv.hpp>
#include <opencv2/stitching.hpp>
#include <opencv2/stitching/detail/blenders.hpp>
#include <opencv2/stitching/detail/seam_finders.hpp>
#include <opencv2/stitching/detail/exposure_compensate.hpp>
#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

// 0=complete, 1=missing real coverage, -1=visual registration failed,
// -2=processing failed, -3=memory failure. No sensor-only fallback.
namespace {
constexpr double PI=3.14159265358979323846;
using Result = std::vector<double>;
struct Camera {
    cv::Matx33f world;
    float fx,fy,cx,cy; // all in registration-image pixels
    cv::Size small;
};
struct Tile {
    int frame;
    cv::Rect low;
    cv::UMat image, mask;
};
cv::Matx33f mat33(const cv::Mat& mat) {
    cv::Mat f; mat.convertTo(f,CV_32F);
    cv::Matx33f m;
    for(int y=0;y<3;++y) for(int x=0;x<3;++x) m(y,x)=f.at<float>(y,x);
    return m;
}
cv::Mat read(const std::string& path) {
    return cv::imread(path,cv::IMREAD_COLOR|cv::IMREAD_IGNORE_ORIENTATION);
}
void warp(const cv::Mat& source,const Camera& c,int width,int height,double origin,
          const cv::Rect& roi,cv::Mat& image,cv::Mat& mask) {
    cv::Mat mx(roi.size(),CV_32F,cv::Scalar(-1)),my(roi.size(),CV_32F,cv::Scalar(-1));
    mask=cv::Mat::zeros(roi.size(),CV_8U);
    const float scaleX=static_cast<float>(source.cols)/c.small.width;
    const float scaleY=static_cast<float>(source.rows)/c.small.height;
    const auto R=c.world.t();
    std::vector<float> sn(roi.width),cs(roi.width);
    for(int x=0;x<roi.width;++x){
        double yaw=origin+2*PI*((roi.x+x+.5)/width-.5);
        sn[x]=static_cast<float>(std::sin(yaw));cs[x]=static_cast<float>(std::cos(yaw));
    }
    for(int y=0;y<roi.height;++y){
        double pitch=PI/2-PI*(roi.y+y+.5)/height;
        float cp=std::cos(pitch),sp=std::sin(pitch);
        auto* a=mx.ptr<float>(y);auto* b=my.ptr<float>(y);auto* m=mask.ptr<uchar>(y);
        for(int x=0;x<roi.width;++x){
            cv::Vec3f ray=R*cv::Vec3f(sn[x]*cp,cs[x]*cp,sp);
            if(ray[2]<=0.001f)continue;
            float sx=(c.cx+c.fx*ray[0]/ray[2])*scaleX;
            float sy=(c.cy+c.fy*ray[1]/ray[2])*scaleY;
            if(sx<2||sy<2||sx>=source.cols-2||sy>=source.rows-2)continue;
            a[x]=sx;b[x]=sy;m[x]=255;
        }
    }
    cv::remap(source,image,mx,my,cv::INTER_LINEAR,cv::BORDER_CONSTANT);
}
Result compose(const std::vector<std::string>& paths,const std::vector<float>& poses,
               double lensX,double lensY,double origin,int width,const std::string& output) {
    const int n=paths.size(),height=width/2, lw=width/4,lh=height/4;
    if(n<6||n>120||poses.size()!=size_t(n*9)||width<2048||width>4096)return {-2};
    cv::setNumThreads(2);
    std::vector<cv::Mat> images;
    std::vector<cv::Matx33f> sensors;
    for(int i=0;i<n;++i){
        cv::Mat full=read(paths[i]);if(full.empty())return {-2};
        cv::Mat small;double scale=std::min(1.,640./std::max(full.cols,full.rows));
        cv::resize(full,small,cv::Size(),scale,scale,cv::INTER_AREA);
        images.push_back(small);
        cv::Matx33f r;
        for(int y=0;y<3;++y)for(int x=0;x<3;++x)
            r(y,x)=poses[9*i+3*y+x]*(x==0?1.f:-1.f);
        sensors.push_back(r);
    }
    auto stitcher=cv::Stitcher::create(cv::Stitcher::PANORAMA);
    stitcher->setRegistrationResol(-1);
    stitcher->setWaveCorrection(false);
    stitcher->setFeaturesFinder(cv::SIFT::create(1800));
#if CV_VERSION_MAJOR > 4 || (CV_VERSION_MAJOR == 4 && CV_VERSION_MINOR >= 12)
    // The capture guide intentionally overlaps; do not discard strong
    // neighboring matches solely because their confidence exceeds 3.
    stitcher->setFeaturesMatcher(cv::detail::BestOf2NearestMatcher::create(false,.3f,6,6,3.4));
#endif
    stitcher->setPanoConfidenceThresh(0.55);
    cv::Mat match(n,n,CV_8U,cv::Scalar(0));
    for(int i=0;i<n;++i)for(int j=0;j<n;++j)if(i!=j){
        float dot=0;for(int k=0;k<3;++k)dot+=sensors[i](k,2)*sensors[j](k,2);
        if(dot>-.28f)match.at<uchar>(i,j)=255;
    }
    auto mask=match.getUMat(cv::ACCESS_READ);stitcher->setMatchingMask(mask);
    if(stitcher->estimateTransform(images)!=cv::Stitcher::OK)return {-1};
    auto params=stitcher->cameras();auto component=stitcher->component();
    // Never publish a panorama silently dropping featureless photographs.
    if(params.size()!=size_t(n)||component.size()!=size_t(n))return {-1};
    int anchor=-1;for(int j=0;j<n;++j)if(component[j]==0)anchor=j;
    if(anchor<0)return {-1};
    cv::Matx33f common=sensors[0]*mat33(params[anchor].R).t();
    std::vector<Camera> cameras(n);
    for(int j=0;j<n;++j){
        int i=component[j];if(i<0||i>=n)return {-1};
        const auto& p=params[j];
        auto R=common*mat33(p.R);
        float dot=0;for(int k=0;k<3;++k)dot+=R(k,2)*sensors[i](k,2);
        double expected=std::max(images[i].cols/lensX,images[i].rows/lensY);
        // Prevent a convincing but geometrically unrelated repeated-pattern match.
        if(dot<std::cos(25.*PI/180.)||!std::isfinite(p.focal)||
           p.focal<expected*.55||p.focal>expected*1.8||
           !std::isfinite(p.aspect)||p.aspect<.75||p.aspect>1.3)return {-1};
        cameras[i]={R,float(p.focal),float(p.focal*p.aspect),float(p.ppx),float(p.ppy),images[i].size()};
    }
    stitcher.release();
    std::vector<Tile> tiles;
    std::vector<cv::Point> corners;
    std::vector<cv::UMat> colorLow,maskLow;
    cv::Mat coverageLow=cv::Mat::zeros(lh,lw,CV_8U);
    for(int i=0;i<n;++i) {
        cv::Mat color,valid;warp(images[i],cameras[i],lw,lh,origin,cv::Rect(0,0,lw,lh),color,valid);
        cv::bitwise_or(coverageLow,valid,coverageLow);
        cv::Rect bounds=cv::boundingRect(valid);
        if(bounds.empty())return {-1};
        // A photo crossing longitude zero has two disjoint small rectangles.
        // Split only then; otherwise retain a single continuous image.
        std::vector<cv::Rect> parts{cv::Rect(0,0,lw,lh)};
        if(bounds.width>lw*3/4)parts={cv::Rect(0,0,lw/2,lh),cv::Rect(lw/2,0,lw-lw/2,lh)};
        for(const auto& part:parts){
            cv::Rect b=cv::boundingRect(valid(part));if(b.empty())continue;
            b.x+=part.x;b.y+=part.y;
            b=(cv::Rect(b.x-3,b.y-3,b.width+6,b.height+6)&part);
            Tile t;t.frame=i;t.low=b;
            color(b).copyTo(t.image);valid(b).copyTo(t.mask);
            tiles.push_back(t);corners.push_back(b.tl());colorLow.push_back(t.image);maskLow.push_back(t.mask.clone());
        }
    }
    // No fabricated coverage: measure actual warped pixels, not target count.
    auto missing=[&](const cv::Mat& valid)->Result {
        int absent=valid.rows*valid.cols-cv::countNonZero(valid);
        if(!absent)return {0};
        int bx=0,by=0,best=-1;
        for(int gy=0;gy<12;++gy)for(int gx=0;gx<24;++gx){
            cv::Rect r(gx*valid.cols/24,gy*valid.rows/12,
                       (gx+1)*valid.cols/24-gx*valid.cols/24,
                       (gy+1)*valid.rows/12-gy*valid.rows/12);
            int misses=r.area()-cv::countNonZero(valid(r));
            if(misses<=best)continue;best=misses;
            if(misses>0)for(int y=r.y;y<r.y+r.height;++y)for(int x=r.x;x<r.x+r.width;++x)
                if(!valid.at<uchar>(y,x)){bx=x;by=y;}
        }
        return {1,1.-double(absent)/(valid.rows*valid.cols),
           origin+2*PI*((bx+.5)/valid.cols-.5),PI/2-PI*(by+.5)/valid.rows,double(absent)};
    };
    auto gap=missing(coverageLow);if(gap[0]!=0)return gap;
    auto exposure=cv::detail::ExposureCompensator::createDefault(cv::detail::ExposureCompensator::GAIN);
    exposure->feed(corners,colorLow,maskLow);
    std::vector<cv::UMat> floats;
    for(int i=0;i<int(colorLow.size());++i){
        exposure->apply(i,corners[i],colorLow[i],maskLow[i]);
        cv::UMat f;colorLow[i].convertTo(f,CV_32F);floats.push_back(f);
    }
    cv::detail::GraphCutSeamFinder seam(cv::detail::GraphCutSeamFinder::COST_COLOR_GRAD);
    seam.find(floats,corners,maskLow);
    floats.clear();colorLow.clear();images.clear();
    cv::detail::MultiBandBlender blender(false,4);
    blender.prepare(cv::Rect(0,0,width,height));
    cv::Mat coverage=cv::Mat::zeros(height,width,CV_8U);
    for(int j=0;j<int(tiles.size());++j){
        const auto& t=tiles[j];cv::Mat source=read(paths[t.frame]);if(source.empty())return {-2};
        cv::Rect r(t.low.x*4,t.low.y*4,t.low.width*4,t.low.height*4);
        cv::Mat color,valid;warp(source,cameras[t.frame],width,height,origin,r,color,valid);
        cv::Mat sub=coverage(r);cv::bitwise_or(sub,valid,sub);
        // Enlarge the seam locally, then multiband blend, intersecting real pixels.
        cv::Mat seamMask,large;cv::dilate(maskLow[j].getMat(cv::ACCESS_READ),seamMask,cv::Mat());
        cv::resize(seamMask,large,valid.size(),0,0,cv::INTER_LINEAR);
        cv::bitwise_and(large,valid,large);
        exposure->apply(j,corners[j],color,valid);
        cv::Mat signedColor;color.convertTo(signedColor,CV_16S);
        blender.feed(signedColor,large,r.tl());
    }
    gap=missing(coverage);if(gap[0]!=0)return gap;
    cv::Mat result,finalMask;blender.blend(result,finalMask);
    if(cv::countNonZero(finalMask)!=width*height)return {-2}; // no black/fabricated seam holes
    cv::Mat jpg;result.convertTo(jpg,CV_8U);
    for(int quality:{94,90,85,78}){
        std::vector<uchar> bytes;if(!cv::imencode(".jpg",jpg,bytes,{cv::IMWRITE_JPEG_QUALITY,quality}))return {-2};
        if(bytes.size()>5242880)continue;
        FILE* f=std::fopen(output.c_str(),"wb");if(!f)return {-2};
        size_t written=std::fwrite(bytes.data(),1,bytes.size(),f);std::fclose(f);
        return written==bytes.size()?Result{0}:Result{-2};
    }
    return {-2};
}
}
#ifndef SPHERE_CV_HOST_TEST
extern "C" JNIEXPORT jdoubleArray JNICALL
Java_com_example_mercadocentral_1app_SphereCv_nativeCompose(JNIEnv* env,jobject,
    jobjectArray input,jfloatArray matrices,jdouble lensX,jdouble lensY,jdouble origin,
    jint width,jstring target){
    Result r;
    try {
        std::vector<std::string> paths;
        for(jsize i=0;i<env->GetArrayLength(input);++i){
            auto s=static_cast<jstring>(env->GetObjectArrayElement(input,i));
            const char* p=env->GetStringUTFChars(s,nullptr);paths.emplace_back(p);env->ReleaseStringUTFChars(s,p);env->DeleteLocalRef(s);
        }
        std::vector<float> poses(env->GetArrayLength(matrices));env->GetFloatArrayRegion(matrices,0,poses.size(),poses.data());
        const char* p=env->GetStringUTFChars(target,nullptr);std::string path=p;env->ReleaseStringUTFChars(target,p);
        r=compose(paths,poses,lensX,lensY,origin,width,path);
    }catch(const std::bad_alloc&){r={-3};}
    catch(const cv::Exception& e){r={e.code==cv::Error::StsNoMem?-3.:-2.};}
    catch(...){r={-2};}
    auto out=env->NewDoubleArray(r.size());env->SetDoubleArrayRegion(out,0,r.size(),r.data());return out;
}
#else
int main(){
    cv::Mat src(480,320,CV_8UC3,cv::Scalar(100,150,200));
    Camera c{cv::Matx33f(1,0,0,0,0,1,0,-1,0),240,240,160,240,src.size()};
    cv::Mat img,mask;
    warp(src,c,1024,512,0,cv::Rect(0,0,1024,512),img,mask);
    if(mask.at<uchar>(256,512)!=255 || mask.at<uchar>(256,0)!=0 ||
       mask.at<uchar>(0,512)!=0 || mask.at<uchar>(511,512)!=0 ||
       img.at<cv::Vec3b>(256,512)!=cv::Vec3b(100,150,200)) return 1;
    // Generate a pure rotation about one optical center, rather than
    // translating image crops (which does not model a spherical camera).
    cv::Mat texture(480,640,CV_8UC3,cv::Scalar(80,105,125));
    cv::RNG rng(29);
    for(int i=0;i<220;++i){
        cv::Point pt(rng.uniform(12,628),rng.uniform(12,468));
        cv::circle(texture,pt,rng.uniform(3,13),cv::Scalar(rng.uniform(0,256),
            rng.uniform(0,256),rng.uniform(0,256)),rng.uniform(1,4),cv::LINE_AA);
        cv::line(texture,pt,pt+cv::Point(rng.uniform(-25,25),rng.uniform(-25,25)),
            cv::Scalar(rng.uniform(0,256),rng.uniform(0,256),rng.uniform(0,256)),2,cv::LINE_AA);
    }
    cv::Matx33d K(460,0,320,0,460,240,0,0,1);
    double a=15*PI/180;
    cv::Matx33d R(std::cos(a),0,std::sin(a),0,1,0,-std::sin(a),0,std::cos(a));
    cv::Mat shifted;
    cv::warpPerspective(texture,shifted,cv::Mat(K*R*K.inv()),texture.size());
    std::vector<cv::Mat> views={texture,shifted};
    auto stitch=cv::Stitcher::create(cv::Stitcher::PANORAMA);
    stitch->setFeaturesFinder(cv::SIFT::create(180));
    stitch->setWaveCorrection(false);
    stitch->setPanoConfidenceThresh(.55);
    auto status=stitch->estimateTransform(views);
    std::printf("Rotated-view registration status=%d\n",int(status));
    if(status!=cv::Stitcher::OK || stitch->component().size()!=2) return 2;
    std::puts("Projection and overlapping-image registration passed.");
    return 0;
}
#endif
