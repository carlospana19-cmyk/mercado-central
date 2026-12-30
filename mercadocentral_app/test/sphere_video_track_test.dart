import 'dart:math' as math;
import 'package:flutter_test/flutter_test.dart';
import 'package:mercadocentral_app/features/ads/widgets/sphere_guide.dart';
import 'package:mercadocentral_app/features/ads/widgets/sphere_video_track.dart';

List<double> matrix(double yaw,double pitch) {
  return [math.cos(yaw),-math.sin(yaw)*math.sin(pitch),-math.sin(yaw)*math.cos(pitch),
    -math.sin(yaw),-math.cos(yaw)*math.sin(pitch),-math.cos(yaw)*math.cos(pitch),
    0,math.cos(pitch),-math.sin(pitch)];
}
int hold(SphereVideoTrack t,int start,SphereTarget target) {
  for(var ms=start;ms<=start+920;ms+=40) {
    t.add(ms,matrix(target.yaw,target.pitch));
  }
  return start+1000;
}
void main(){
  test('continuous track requires stable dwell, captures exactly once for each region and closure',(){
    const first=SphereTarget(0,0);
    final plan=[first,const SphereTarget(.7,0),const SphereTarget(0,math.pi/2),
      const SphereTarget(0,-math.pi/2),first];
    final t=SphereVideoTrack(plan);
    var ms=400;
    for(final target in plan) {ms=hold(t,ms,target);}
    expect(t.complete,isTrue);
    expect(t.groups.length,5);
    final times=t.groups.expand((e)=>e).map((r)=>r['ms'] as int).toList();
    expect(times.toSet().length,times.length);
    expect(times,[...times]..sort());
    expect(t.add(ms,matrix(0,0)),isFalse);
  });
  test('off target, fast movement, duplicate timestamps and gaps never advance',(){
    final t=SphereVideoTrack([const SphereTarget(0,0)]);
    for(var i=400;i<1600;i+=40) t.add(i,matrix(.2,0));
    expect(t.groups,isEmpty);
    t.add(1600,matrix(0,0));
    t.add(1600,matrix(0,0));
    t.add(2050,matrix(0,0)); // Gap resets dwell.
    expect(t.groups,isEmpty);
    hold(t,2090,const SphereTarget(0,0));
    expect(t.complete,isTrue);
  });
  test('video aspect ratio respects the narrower portrait crop',(){
    final lens=sphereVideoLens([.9,1.2],9/16);
    expect(lens[0],closeTo(.675,.001));
    expect(lens[1],1.2);
    final plan=sphereTargets(0,lens);
    expect(plan.length,lessThanOrEqualTo(120));
    expect(plan.any((t)=>t.pitch==math.pi/2),isTrue);
    expect(plan.any((t)=>t.pitch==-math.pi/2),isTrue);
  });
}
