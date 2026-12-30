import 'dart:math' as math;

import 'sphere_guide.dart';

/// The video is a single uninterrupted clip. These groups are only timestamps
/// and sensor poses; no still-camera shutter is used.
class SphereVideoTrack {
  SphereVideoTrack(this.targets);
  final List<SphereTarget> targets;
  static const holdMs = 900;
  static const maxGapMs = 180;
  static const maxDurationMs = 240000;
  final groups = <List<Map<String, Object>>>[];
  final _window = <Map<String, Object>>[];
  int? _lastMs;
  SphereTarget? get target =>
      groups.length < targets.length ? targets[groups.length] : null;
  bool get complete => groups.length == targets.length;

  /// Returns true once a new region has a stable video window. Sensor gaps,
  /// off-target motion, and rapid roll reset only the current window.
  bool add(int ms, List<double> pose) {
    if (complete || ms < 400 || ms > maxDurationMs ||
        pose.length != 9 || pose.any((v) => !v.isFinite)) return false;
    if (_lastMs != null && ms <= _lastMs!) return false;
    final gap = _lastMs != null && ms - _lastMs! > maxGapMs;
    _lastMs = ms;
    if (gap || cameraDistance(pose, target!) > .085) {
      _window.clear();
      if (cameraDistance(pose, target!) > .085) return false;
    }
    if (_window.isNotEmpty) {
      final previous = _window.first['matrix']! as List<double>;
      final maxChange = List.generate(9, (i) => (pose[i]-previous[i]).abs())
          .reduce(math.max);
      if (maxChange > .075) _window.clear();
    }
    _window.add({'ms': ms,'matrix': List<double>.of(pose)});
    final first = _window.first['ms']! as int;
    if (ms - first < holdMs) return false;
    // Choose two times from the middle of the stable interval, not the
    // transition at either edge. Native decoding keeps the sharper image.
    Map<String,Object> nearest(int t) => _window.reduce((a,b) =>
        ((a['ms']! as int)-t).abs() <= ((b['ms']! as int)-t).abs() ? a : b);
    final one = nearest(first + 360), two = nearest(first + 540);
    groups.add([one, if (one != two) two]);
    _window.clear();
    return true;
  }
}

/// Center-crop the still sensor FOV to the portrait video aspect ratio.
/// Actual encoded dimensions are checked natively before composing.
List<double> sphereVideoLens(List<double> sensor, double aspect) {
  final ratio = sensor[0] / sensor[1];
  return aspect < ratio
      ? [sensor[1] * aspect, sensor[1]]
      : [sensor[0], sensor[0] / aspect];
}
