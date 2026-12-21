// Build the actual compositor, replacing only its JNI boundary.
#define SPHERE_CV_HOST_TEST
#define main sphereUnitChecks
#include "../../android/app/src/main/cpp/sphere_cv.cpp"
#undef main
#include <iostream>
#include <filesystem>

namespace {
cv::Matx33f upright(double y, double p) {
    float cy=cos(y),sy=sin(y),cp=cos(p),sp=sin(p);
    return {cy,sp*sy,cp*sy, -sy,sp*cy,cp*cy, 0,-cp,sp};
}
struct Fixture {
    std::vector<std::string> paths;
    std::vector<float> poses;
    cv::Mat texture;
    std::string dir;
    static constexpr double lensX=1.12,lensY=1.49,origin=.43;
    Fixture(std::string directory) : dir(directory) {
        // Reproducible textured environment. Generate original camera views
        // independently of warp(), with the Android sensor convention.
        std::filesystem::create_directories(dir);
        texture=cv::Mat(1024,2048,CV_8UC3,cv::Scalar(153,148,165));
        cv::RNG rng(2901);
        for(int i=0;i<7200;++i){
            cv::Point p(rng.uniform(0,2048),rng.uniform(0,1024));
            cv::Scalar c(rng.uniform(15,240),rng.uniform(15,240),rng.uniform(15,240));
            if(i%2)cv::circle(texture,p,rng.uniform(2,12),c,-1,cv::LINE_AA);
            else cv::rectangle(texture,p,p+cv::Point(rng.uniform(3,21),rng.uniform(4,22)),c,-1);
        }
        auto ring=[&](double pitch, int count){
            for(int i=0;i<count;++i) append(origin+2*PI*i/count,pitch);
        };
        ring(0,12);
        for(int sign:{1,-1}){ring(sign*PI/6,10);ring(sign*PI/3,6);ring(sign*PI/2,1);}
    }
    void append(double yaw,double pitch) {
        int i=int(paths.size());
        auto truth=upright(yaw,pitch);
        auto sensor=upright(yaw+.005*sin(i),pitch+.004*sin(3*i));
        for(int r=0;r<3;++r)for(int c=0;c<3;++c)
            poses.push_back(sensor(r,c)*(c==0?1:-1));
        // 9:16 capture with a 4:3 physical sensor, as in phone previews.
        const int w=360,h=640;
        double f=h/lensY;
        cv::Mat mx(h,w,CV_32F),my(h,w,CV_32F);
        for(int v=0;v<h;++v)for(int u=0;u<w;++u){
            cv::Vec3f a=truth*cv::Vec3f((u-w*.5)/f,(v-h*.5)/f,1);
            double y=atan2(a[0],a[1])-origin;
            double p=atan2(a[2],hypot(a[0],a[1]));
            mx.at<float>(v,u)=(.5+y/(2*PI))*texture.cols-.5;
            my.at<float>(v,u)=(.5-p/PI)*texture.rows-.5;
        }
        cv::Mat view;
        cv::remap(texture,view,mx,my,cv::INTER_LINEAR,cv::BORDER_WRAP);
        paths.push_back(dir+"/frame"+std::to_string(i)+".jpg");
        if(!cv::imwrite(paths.back(),view)) throw std::runtime_error("fixture write");
    }
};
}
int main(int argc,char** argv) {
    if(argc!=3||sphereUnitChecks()!=0) return 1;
    const int width=std::stoi(argv[2]);
    std::cout << "OpenCV " << CV_VERSION << std::endl;
    try {
        Fixture f(argv[1]);
        if(f.paths.size()!=46) return 2;
        std::string output=f.dir+"/result.jpg";
        if(width==3072) {
            // The sky/ceiling may have no descriptors. The rest must still align.
            cv::imwrite(f.paths[28],cv::Mat(640,360,CV_8UC3,cv::Scalar(153,148,165)));
        }
        double previous=0;
        std::string stage;
        auto progress=[&](double value,const char* step){
            if(previous>value+1e-7||value>1)throw std::runtime_error("bad progress");
            if(stage!=step)std::cout<<step<<" "<<value<<std::endl;
            previous=value;stage=step;
        };
        auto code=compose(f.paths,f.poses,f.lensX,f.lensY,f.origin,width,output,progress);
        if(!code.empty()&&code[0]==0&&previous<.96) return 7;
        std::cout<<"46 views incl. poles, compose result";
        for(double x:code) std::cout<<" "<<x;
        std::cout<<std::endl;
        if(code.empty() || code[0]!=0) return 3;
        auto jpg=cv::imread(output);
        if(jpg.size()!=cv::Size(width,width/2)||std::filesystem::file_size(output)>5242880) return 4;
        if(width==3072&&(code.size()<2||code[1]<1))return 8;
        std::cout<<"JPEG "<<jpg.cols<<"x"<<jpg.rows<<" bytes "<<std::filesystem::file_size(output)<<std::endl;
        cv::resize(jpg,jpg,f.texture.size(),0,0,cv::INTER_AREA);
        cv::Mat diff;cv::absdiff(f.texture,jpg,diff);
        auto avg=cv::mean(diff);
        auto roi=cv::Rect(0,125,2048,774);
        cv::Mat gray;cv::cvtColor(jpg,gray,cv::COLOR_BGR2GRAY);
        std::cout<<"mean absolute error BGR="<<avg<<"; nonblack pixels="<<cv::countNonZero(gray)<<std::endl;
        if(cv::countNonZero(gray)!=int(gray.total())||cv::mean(diff(roi))[1]>30)return 5;
        std::cout<<"46-view JPEG pipeline passed."<<std::endl;
        if(width==2048){
            std::string bad=f.dir+"/rejected.jpg";
            auto partial=f.paths;
            partial.resize(12);
            auto poses=f.poses;
            poses.resize(12*9);
            auto missing=compose(partial,poses,f.lensX,f.lensY,f.origin,width,bad);
            if(missing.size()!=5||missing[0]!=1||missing[1]>=1||std::filesystem::exists(bad))return 9;
            cv::imwrite(partial[0],cv::Mat(640,360,CV_8UC3,cv::Scalar::all(170)));
            std::fill(partial.begin(),partial.end(),partial.front());
            if(compose(partial,poses,f.lensX,f.lensY,f.origin,width,bad)[0]!=-1||
               std::filesystem::exists(bad))return 10;
            std::cout<<"Missing coverage and textureless-scene guards passed."<<std::endl;
        }
    } catch (const std::exception &e) {
        std::cerr<<"compose exception: "<<e.what()<<std::endl;
        return 6;
    }
    return 0;
}
