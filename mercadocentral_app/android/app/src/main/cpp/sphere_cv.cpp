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
#include <functional>
#include <opencv2/core/ocl.hpp>
#include <cmath>
#include <string>
#include <vector>

// 0=complete, 1=missing real coverage, -1=visual registration failed,
// -2=OpenCV, -3=memory, -4=input, -5=encoding, -6=storage.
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
    cv::Mat weight;
};
using Progress=std::function<void(double,const char*)>;
#include "sphere_alignment.hpp"
cv::Mat read(const std::string& path) {
    return cv::imread(path,cv::IMREAD_COLOR|cv::IMREAD_IGNORE_ORIENTATION);
}
void warp(const cv::Mat& source,const Camera& c,int width,int height,double origin,
          const cv::Rect& roi,cv::Mat& image,cv::Mat& mask,cv::Mat* weight=nullptr) {
    cv::Mat mx(roi.size(),CV_32F,cv::Scalar(-1)),my(roi.size(),CV_32F,cv::Scalar(-1));
    mask=cv::Mat::zeros(roi.size(),CV_8U);
    if(weight)*weight=cv::Mat::zeros(roi.size(),CV_32F);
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
            if(weight) {
                float edge=std::min(std::min(sx,source.cols-sx)/source.cols,
                                    std::min(sy,source.rows-sy)/source.rows);
                weight->at<float>(y,x)=std::pow(ray[2],5.f)*std::min(1.f,8.f*edge);
            }
        }
    }
    cv::remap(source,image,mx,my,cv::INTER_LINEAR,cv::BORDER_CONSTANT);
}
// Fit a limited per-image color gain and offset from real overlapping samples.
// Regularization keeps textureless or occluded views close to their original colors.
struct Tone {
    cv::Vec3d gain{1,1,1}, bias{0,0,0};
    void apply(cv::Mat& image) const {
        for(int y=0;y<image.rows;y++) {
            auto* p=image.ptr<cv::Vec3b>(y);
            for(int x=0;x<image.cols;x++)
                for(int k=0;k<3;k++)p[x][k]=cv::saturate_cast<uchar>(p[x][k]*gain[k]+bias[k]);
        }
    }
};
std::vector<Tone> matchExposure(const std::vector<Tile>& tiles,int n) {
    std::vector<Tone> tone(n);
    for(int k=0;k<3;k++) {
        cv::Mat normal=cv::Mat::zeros(2*n,2*n,CV_64F),rhs=cv::Mat::zeros(2*n,1,CV_64F);
        for(size_t i=0;i<tiles.size();i++)for(size_t j=i+1;j<tiles.size();j++) {
            auto& a=tiles[i];auto& b=tiles[j];
            if(a.frame==b.frame)continue;
            auto area=a.low&b.low;
            if(area.area()<100)continue;
            auto aa=area-a.low.tl(),bb=area-b.low.tl();
            auto av=a.image.getMat(cv::ACCESS_READ)(aa),bv=b.image.getMat(cv::ACCESS_READ)(bb);
            auto am=a.mask.getMat(cv::ACCESS_READ)(aa),bm=b.mask.getMat(cv::ACCESS_READ)(bb);
            auto aw=a.weight(aa),bw=b.weight(bb);
            for(int y=0;y<area.height;y+=3)for(int x=0;x<area.width;x+=3) {
                if(!am.at<uchar>(y,x)||!bm.at<uchar>(y,x))continue;
                double si=aw.at<float>(y,x),sj=bw.at<float>(y,x);
                if(si<.12||sj<.12)continue;
                double u=av.at<cv::Vec3b>(y,x)[k]/255.,v=bv.at<cv::Vec3b>(y,x)[k]/255.;
                if(u<.025||u>.95||v<.025||v>.95||std::abs(u-v)>.32)continue;
                double w=std::min(si,sj)/(1+std::pow((u-v)/.13,2));
                int id[]={2*a.frame,2*a.frame+1,2*b.frame,2*b.frame+1};
                double vals[]={u,1,-v,-1};
                for(int p=0;p<4;p++)for(int q=0;q<4;q++)
                    normal.at<double>(id[p],id[q])+=w*vals[p]*vals[q];
            }
        }
        for(int i=0;i<n;i++) {
            normal.at<double>(2*i,2*i)+=20;rhs.at<double>(2*i)+=20;
            normal.at<double>(2*i+1,2*i+1)+=30;
        }
        cv::Mat sol;
        if(!cv::solve(normal,rhs,sol,cv::DECOMP_CHOLESKY)||!cv::checkRange(sol))continue;
        for(int i=0;i<n;i++) {
            tone[i].gain[k]=std::clamp(sol.at<double>(2*i),.55,1.8);
            tone[i].bias[k]=255*std::clamp(sol.at<double>(2*i+1),-.2,.2);
        }
    }
    return tone;
}
Result compose(const std::vector<std::string>& paths,const std::vector<float>& poses,
               double lensX,double lensY,double origin,int width,const std::string& output,
               const Progress& notify=[](double,const char*){}) {
    const int n=paths.size(),height=width/2, lw=width/4,lh=height/4;
    if(n<6||n>120||poses.size()!=size_t(n*9)||width<2048||width>4096||width%32||!std::isfinite(origin)||
       !(lensX>=.2&&lensX<=4&&lensY>=.2&&lensY<=4))return {-2};
    cv::setNumThreads(2);
    cv::ocl::setUseOpenCL(false);
    std::vector<cv::Mat> images;
    std::vector<cv::Matx33f> sensors;
    for(int i=0;i<n;++i){
        cv::Mat full=read(paths[i]);if(full.empty())return {-4,double(i)};
        cv::Mat small;double scale=std::min(1.,640./std::max(full.cols,full.rows));
        cv::resize(full,small,cv::Size(),scale,scale,cv::INTER_AREA);
        images.push_back(small);
        cv::Matx33f r;
        for(int y=0;y<3;++y)for(int x=0;x<3;++x)
            r(y,x)=poses[9*i+3*y+x]*(x==0?1.f:-1.f);
        sensors.push_back(r);
        notify(.20+.05*(i+1)/n,"decode");
    }
    std::vector<Camera> cameras(n);
    int unsupported=0;
    if(!alignViews(images,sensors,lensX,lensY,cameras,notify,unsupported))return {-1};
    notify(.57,"project");
    std::vector<Tile> tiles;

    cv::Mat coverageLow=cv::Mat::zeros(lh,lw,CV_8U);
    for(int i=0;i<n;++i) {
        cv::Mat color,valid,weight;warp(images[i],cameras[i],lw,lh,origin,cv::Rect(0,0,lw,lh),color,valid,&weight);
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
            t.weight=weight(b).clone();tiles.push_back(t);
        }
        images[i].release();
        notify(.57+.095*(i+1)/n,"project");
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
    notify(.67,"exposure");
    const auto exposure=matchExposure(tiles,n);
    notify(.69,"seams");
    // Prefer the center of an original photo, where perspective and sharpness
    // are strongest. One owner per ray avoids stacking duplicate objects.
    cv::Mat best(lh,lw,CV_32F,cv::Scalar(-1)),owner(lh,lw,CV_16S,cv::Scalar(-1));
    for(int j=0;j<int(tiles.size());j++){
        auto& t=tiles[j];
        auto mask=t.mask.getMat(cv::ACCESS_READ);
        for(int y=0;y<t.low.height;y++)for(int x=0;x<t.low.width;x++) {
            if(!mask.at<uchar>(y,x))continue;
            auto& a=best.at<float>(y+t.low.y,x+t.low.x);
            float w=t.weight.at<float>(y,x);
            if(w>a){a=w;owner.at<short>(y+t.low.y,x+t.low.x)=j;}
        }
    }
    std::vector<cv::Mat> cuts(tiles.size());
    auto element=cv::getStructuringElement(cv::MORPH_ELLIPSE,cv::Size(5,5));
    for(int j=0;j<int(tiles.size());j++) {
        cv::Mat m=(owner(tiles[j].low)==j);
        cv::dilate(m,cuts[j],element);
        tiles[j].image.release();tiles[j].mask.release();tiles[j].weight.release();
    }
    best.release();owner.release();
    // Process a limited number of rows, with a common pyramid grid and
    // overlapping borders. Retain original source pixels for seam-mask gaps.
    cv::Mat jpg(height,width,CV_8UC3);
    cv::Mat coverage=cv::Mat::zeros(height,width,CV_8U);
    const int rows=256, margin=128;
    for(int top=0;top<height;top+=rows){
        int start=std::max(0,top-margin),end=std::min(height,top+rows+margin);
        int last=std::min(top+rows,height);
        cv::Rect strip(0,start,width,end-start);
        cv::Mat direct=cv::Mat::zeros(strip.size(),CV_8UC3);
        cv::detail::MultiBandBlender blender(false,5);
        blender.prepare(strip);
        int fed=0;
        for(int j=0;j<int(tiles.size());++j){
            const auto& t=tiles[j];
            cv::Rect full(t.low.x*4,t.low.y*4,t.low.width*4,t.low.height*4);
            cv::Rect r=full&strip;
            if(r.empty())continue;
            cv::Mat source=read(paths[t.frame]);if(source.empty())return {-4,double(t.frame)};
            cv::Mat color,valid;warp(source,cameras[t.frame],width,height,origin,r,color,valid);
            if(!cv::countNonZero(valid))continue;
            cv::Mat sub=coverage(r);
            cv::bitwise_or(sub,valid,sub);
            exposure[t.frame].apply(color);
            color.copyTo(direct(r-strip.tl()),valid);
            cv::Mat large;
            const cv::Rect crop(0,(r.y-full.y)/4,t.low.width,r.height/4);
            cv::resize(cuts[j](crop),large,valid.size(),0,0,cv::INTER_LINEAR);
            cv::bitwise_and(large,valid,large);
            if(!cv::countNonZero(large))continue;
            cv::Mat signedColor;color.convertTo(signedColor,CV_16S);
            blender.feed(signedColor,large,r.tl());fed++;
        }
        if(fed){
            cv::Mat result,finalMask,blended;
            blender.blend(result,finalMask);
            result.convertTo(blended,CV_8U);
            blended.copyTo(direct,finalMask);
        }
        direct.rowRange(top-start,last-start).copyTo(jpg.rowRange(top,last));
        notify(.71+.25*last/height,"blend");
    }
    gap=missing(coverage);if(gap[0]!=0)return gap;
    notify(.97,"encode");
    for(int quality:{94,90,85,78}){
        std::vector<uchar> bytes;
        if(!cv::imencode(".jpg",jpg,bytes,{cv::IMWRITE_JPEG_QUALITY,quality}))return {-5};
        if(bytes.size()>5242880)continue;
        FILE* f=std::fopen(output.c_str(),"wb");if(!f)return {-6};
        size_t written=std::fwrite(bytes.data(),1,bytes.size(),f);
        bool ok=std::fclose(f)==0;
        return ok&&written==bytes.size()?Result{0,double(unsupported)}:Result{-6};
    }
    return {-5};
}
}
#ifndef SPHERE_CV_HOST_TEST
extern "C" JNIEXPORT jdoubleArray JNICALL
Java_com_example_mercadocentral_1app_SphereCv_nativeCompose(JNIEnv* env,jobject,
    jobjectArray input,jfloatArray matrices,jdouble lensX,jdouble lensY,jdouble origin,
    jint width,jstring target,jobject callback){
    Result r;
    try {
        auto callbackClass=env->GetObjectClass(callback);
        auto report=env->GetMethodID(callbackClass,"report","(DLjava/lang/String;)V");
        if(!report||env->ExceptionCheck())return nullptr;
        Progress notify=[&](double value,const char* stage){
            auto s=env->NewStringUTF(stage);
            if(!s)throw std::bad_alloc();
            env->CallVoidMethod(callback,report,value,s);
            env->DeleteLocalRef(s);
            if(env->ExceptionCheck())throw std::runtime_error("callback");
        };
        std::vector<std::string> paths;
        for(jsize i=0;i<env->GetArrayLength(input);++i){
            auto s=static_cast<jstring>(env->GetObjectArrayElement(input,i));
            const char* p=env->GetStringUTFChars(s,nullptr);if(!p)return nullptr;
            paths.emplace_back(p);env->ReleaseStringUTFChars(s,p);env->DeleteLocalRef(s);
        }
        std::vector<float> poses(env->GetArrayLength(matrices));env->GetFloatArrayRegion(matrices,0,poses.size(),poses.data());
        const char* p=env->GetStringUTFChars(target,nullptr);if(!p)return nullptr;
        std::string path=p;env->ReleaseStringUTFChars(target,p);
        r=compose(paths,poses,lensX,lensY,origin,width,path,notify);
    }catch(const std::bad_alloc&){r={-3};}
    catch(const cv::Exception& e){r={e.code==cv::Error::StsNoMem?-3.:-2.,double(e.code)};}
    catch(...){r={-2};}
    if(env->ExceptionCheck())return nullptr;
    auto out=env->NewDoubleArray(r.size());if(!out)return nullptr;
    env->SetDoubleArrayRegion(out,0,r.size(),r.data());return out;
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
