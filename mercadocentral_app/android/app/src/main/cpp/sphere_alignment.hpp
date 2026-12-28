// Register only visually consistent neighbors, using sensor poses as priors.
// Camera axes are right, down, forward in the shared Android world frame.
// Keep a common focal length across views taken with the same physical lens.
struct Tie {
    int a,b;
    cv::Point2f u,v;  // image coordinates normalized by the nominal focal
    cv::Vec3d residual;
    double weight;
};
struct Features {
    std::vector<cv::KeyPoint> points;
    cv::Mat descriptors;
    float f;
    cv::Point2f center;
    cv::Point2f normalized(int i) const { return (points[i].pt-center)*(1.f/f); }
};
static cv::Vec3d direction(const cv::Matx33d& r, cv::Point2f p, double focal) {
    cv::Vec3d ray=r*cv::Vec3d(p.x,p.y,focal);
    return ray*(1./cv::norm(ray));
}
static cv::Vec3d forward(const cv::Matx33d& r) {
    return {r(0,2),r(1,2),r(2,2)};
}
static double median(std::vector<double> values) {
    auto mid=values.begin()+values.size()/2;
    std::nth_element(values.begin(),mid,values.end());
    return *mid;
}
static void neighbors(const Features& a,const Features& b,
                      const cv::Matx33d& ra,const cv::Matx33d& rb,
                      int i,int j,std::vector<Tie>& all) {
    if(a.descriptors.rows<6 || b.descriptors.rows<6)return;
    std::vector<std::vector<cv::DMatch>> pairs;
    cv::BFMatcher matcher(cv::NORM_L2);
    matcher.knnMatch(a.descriptors,b.descriptors,pairs,2);
    std::vector<Tie> local;
    std::vector<double> components[3];
    std::vector<bool> used(b.descriptors.rows,false);
    for(const auto& pair:pairs){
        if(pair.size()<2||pair[0].distance>=.795f*pair[1].distance) continue;
        const auto& m=pair[0];
        if(used[m.trainIdx]) continue;
        auto u=a.normalized(m.queryIdx),v=b.normalized(m.trainIdx);
        auto delta=direction(ra,u,1)-direction(rb,v,1);
        if(cv::norm(delta)>.145) continue; // reject unrelated repeated structures
        used[m.trainIdx]=true;
        local.push_back({i,j,u,v,delta,1});
        for(int k=0;k<3;k++) components[k].push_back(delta[k]);
    }
    if(local.size()<5)return;
    cv::Vec3d center(median(components[0]),median(components[1]),median(components[2]));
    size_t start=all.size();
    for(const auto& tie:local)if(cv::norm(tie.residual-center)<.042)all.push_back(tie);
    if(all.size()-start<5){all.resize(start);return;}
    double w=std::min(1.,40./(all.size()-start));
    for(size_t k=start;k<all.size();k++) all[k].weight=w;
}
// Robust least squares on 3D viewing rays. Each correspondence touches two
// rotations and one focal parameter. No optimization over per-image warps.
static bool refine(const std::vector<Tie>& ties,std::vector<cv::Matx33d>& rot,
                   double& f,const Progress& notify,int& unsupported){
    const int n=int(rot.size()),dim=3*n+1;
    if(ties.size()<size_t(n*2))return false;
    auto prior=rot;
    for(int iteration=0;iteration<9;iteration++) {
        cv::Mat normal=cv::Mat::zeros(dim,dim,CV_64F);
        cv::Mat rhs=cv::Mat::zeros(dim,1,CV_64F);
        double scale=std::max(.005,.05*std::pow(.62,iteration));
        for(const auto& t:ties) {
            auto a=direction(rot[t.a],t.u,f),b=direction(rot[t.b],t.v,f);
            cv::Vec3d e=a-b;
            double w=t.weight/(1.+e.dot(e)/(scale*scale));
            auto za=forward(rot[t.a]),zb=forward(rot[t.b]);
            double ca=za.dot(a),cb=zb.dot(b);
            cv::Vec3d J[7]={
                {0,-a[2],a[1]}, {a[2],0,-a[0]}, {-a[1],a[0],0},
                {0,b[2],-b[1]}, {-b[2],0,b[0]}, {b[1],-b[0],0},
                ca*(za-ca*a)-cb*(zb-cb*b)
            };
            int id[7]={3*t.a,3*t.a+1,3*t.a+2,3*t.b,3*t.b+1,3*t.b+2,dim-1};
            for(int k=0;k<7;k++) {
                rhs.at<double>(id[k])-=w*J[k].dot(e);
                auto* row=normal.ptr<double>(id[k]);
                for(int l=0;l<7;l++) row[id[l]]+=w*J[k].dot(J[l]);
            }
        }
        // Bound weakly supported directions to the IMU pose and anchor yaw.
        for(int i=0;i<n;i++){
            cv::Vec3d delta;
            cv::Rodrigues(rot[i]*prior[i].t(),delta);
            double strength=i==0?8.:.45;
            for(int k=0;k<3;k++){
                normal.at<double>(3*i+k,3*i+k)+=strength;
                rhs.at<double>(3*i+k)-=strength*delta[k];
            }
        }
        normal.at<double>(dim-1,dim-1)+=.8;
        rhs.at<double>(dim-1)-=.8*std::log(f);
        cv::Mat step;
        if(!cv::solve(normal,rhs,step,cv::DECOMP_CHOLESKY)||!cv::checkRange(step))return false;
        for(int i=0;i<n;i++) {
            cv::Vec3d v(step.at<double>(3*i),step.at<double>(3*i+1),step.at<double>(3*i+2));
            cv::Matx33d d;cv::Rodrigues(v,d);
            rot[i]=d*rot[i];
            if(forward(rot[i]).dot(forward(prior[i]))<.976)return false;
        }
        f=std::clamp(f*std::exp(step.at<double>(dim-1)),.84,1.24);
        notify(.49+.08*(iteration+1)/9.,"refine");
    }
    std::vector<int> support(n,0);
    int accepted=0;
    for(const auto& t:ties) {
        auto e=direction(rot[t.a],t.u,f)-direction(rot[t.b],t.v,f);
        if(cv::norm(e)<.019){support[t.a]++;support[t.b]++;accepted++;}
    }
    unsupported=int(std::count_if(support.begin(),support.end(),[](int k){return k<5;}));
    // Weak regions can still be projected as an explicitly labeled draft;
    // the UI prevents use when more than one sixth of the views are weak.
    // Preserve the rotation, correspondence and true-coverage checks.
    return unsupported<=n/2 && accepted>=std::max(n*2,int(ties.size()/3));
}
static bool alignViews(const std::vector<cv::Mat>& images,const std::vector<cv::Matx33f>& sensors,
                       double lensX,double lensY,std::vector<Camera>& cameras,
                       const Progress& notify,int& unsupported){
    const int n=int(images.size());
    std::vector<Features> feats(n);
    std::vector<cv::Matx33d> rot(n);
    auto sift=cv::SIFT::create(1000,3,.015);
    auto contrast=cv::createCLAHE(2.5,cv::Size(8,8));
    for(int i=0;i<n;i++) {
        cv::Mat gray;cv::cvtColor(images[i],gray,cv::COLOR_BGR2GRAY);
        auto& a=feats[i];
        a.f=float(std::max(gray.cols/lensX,gray.rows/lensY));
        a.center=cv::Point2f(gray.cols*.5f,gray.rows*.5f);
        rot[i]=cv::Matx33d(sensors[i]);
        // Contrast enhancement is used only for matching, never for the output.
        contrast->apply(gray,gray);
        sift->detectAndCompute(gray,cv::noArray(),a.points,a.descriptors);
        // RootSIFT: compare normalized histograms to better tolerate exposure changes.
        for(int j=0;j<a.descriptors.rows;j++) {
            auto row=a.descriptors.row(j);
            cv::normalize(row,row,1.,0.,cv::NORM_L1);
        }
        if(!a.descriptors.empty())cv::sqrt(a.descriptors,a.descriptors);
        notify(.25+.12*(i+1)/n,"features");
    }
    std::vector<Tie> ties;
    for(int i=0;i<n;i++) {
        for(int j=i+1;j<n;j++) {
            double angle=std::min(1.37,2.*std::atan(std::hypot(images[i].cols,images[i].rows)/(.2+2*feats[i].f)));
            if(forward(rot[i]).dot(forward(rot[j]))<std::cos(angle*.85)) continue;
            neighbors(feats[i],feats[j],rot[i],rot[j],i,j,ties);
        }
        feats[i].descriptors.release();
        notify(.37+.12*(i+1)/n,"match");
    }
    double multiplier=1;
    if(!refine(ties,rot,multiplier,notify,unsupported))return false;
    for(int i=0;i<n;i++) {
        float f=float(multiplier*feats[i].f);
        cameras[i]={cv::Matx33f(rot[i]),f,f,feats[i].center.x,feats[i].center.y,images[i].size()};
    }
    return true;
}
