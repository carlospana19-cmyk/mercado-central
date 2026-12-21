import 'dart:math' as math;

class SphereTarget {
  const SphereTarget(this.yaw, this.pitch);
  final double yaw, pitch;
  List<double> get direction => [
        math.sin(yaw) * math.cos(pitch),
        math.cos(yaw) * math.cos(pitch),
        math.sin(pitch)
      ];
}

double cameraDistance(List<double> pose, SphereTarget target) {
  final d = target.direction;
  return math.acos(
      (-pose[2] * d[0] - pose[5] * d[1] - pose[8] * d[2]).clamp(-1.0, 1.0));
}

/// Targets cover each ring once; poles are photographed once each.
List<SphereTarget> sphereTargets(double origin, List<double> lens) {
  final horizontal = 2 * math.atan(lens[0] / 2);
  final vertical = 2 * math.atan(lens[1] / 2);
  final rings = (math.pi / 2 / (vertical * .5)).ceil();
  final targets = <SphereTarget>[];
  void ring(double pitch) {
    final count = math.max(
        3, (2 * math.pi * math.cos(pitch) / (horizontal * .55)).ceil());
    for (var i = 0; i < count; i++) {
      targets.add(SphereTarget(origin + i * 2 * math.pi / count, pitch));
    }
  }

  ring(0);
  for (var i = 1; i < rings; i++) {
    ring(i * math.pi / 2 / rings);
  }
  targets.add(SphereTarget(origin, math.pi / 2));
  for (var i = 1; i < rings; i++) {
    ring(-i * math.pi / 2 / rings);
  }
  targets.add(SphereTarget(origin, -math.pi / 2));
  return targets;
}

/// Camera elevation in degrees: positive when pointing at the ceiling.
double cameraElevation(List<double> pose) =>
    math.asin((-pose[8]).clamp(-1.0, 1.0)) * 180 / math.pi;

const double initialElevationLimit = 15;

bool canFixSphereStart(List<double> pose) =>
    cameraElevation(pose).abs() <= initialElevationLimit;

SphereTarget horizontalStartTarget(List<double> pose) =>
    SphereTarget(math.atan2(-pose[2], -pose[5]), 0);

/// A screen-space cue; positive x points right, positive y points down.
enum SphereCue { left, right, up, down }

SphereCue directionCue(double dx, double dy) => dx.abs() >= dy.abs()
    ? (dx >= 0 ? SphereCue.right : SphereCue.left)
    : (dy >= 0 ? SphereCue.down : SphereCue.up);
