import 'dart:math' as m;
import 'package:flutter_test/flutter_test.dart';
import 'package:mercadocentral_app/features/ads/widgets/sphere_guide.dart';
import 'package:mercadocentral_app/features/ads/widgets/spin_capture.dart';

void main() {
  test('targets unique, include both poles and fixed first heading', () {
    final targets = sphereTargets(.4, [.8, 1.1]);
    expect(targets.first.yaw, .4);
    expect(targets.first.pitch, 0);
    expect(targets.where((t) => t.pitch == m.pi / 2).length, 1);
    expect(targets.where((t) => t.pitch == -m.pi / 2).length, 1);
    expect(targets.map((t) => '${t.yaw},${t.pitch}').toSet().length,
        targets.length);
    expect(targets.length, lessThanOrEqualTo(120));
  });
  test('ideal portrait projections cover sampled sphere with overlap', () {
    for (final lens in [
      [.8, 1.1],
      [1.0, 1.3],
      [1.3, 1.7]
    ]) {
      final targets = sphereTargets(.3, lens);
      for (var y = -90; y <= 90; y += 3) {
        for (var x = 0; x < 360; x += 3) {
          final u = SphereTarget(x * m.pi / 180, y * m.pi / 180).direction;
          final covered = targets.any((t) {
            final d = t.direction;
            final z = u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
            if (z <= 0) return false;
            final rx = m.cos(t.yaw) * u[0] - m.sin(t.yaw) * u[1];
            final ry = -m.sin(t.pitch) * m.sin(t.yaw) * u[0] -
                m.sin(t.pitch) * m.cos(t.yaw) * u[1] +
                m.cos(t.pitch) * u[2];
            return rx.abs() / z < lens[0] * .48 && ry.abs() / z < lens[1] * .48;
          });
          expect(covered, isTrue, reason: 'lens $lens at $x, $y');
        }
      }
    }
  });
  test('pose distance uses camera optical axis, including poles', () {
    expect(
        cameraDistance([1, 0, 0, 0, 0, -1, 0, 1, 0], const SphereTarget(0, 0)),
        closeTo(0, 1e-8));
    expect(
        cameraDistance(
            [1, 0, 0, 0, -1, 0, 0, 0, -1], const SphereTarget(0, m.pi / 2)),
        closeTo(0, 1e-8));
  });
  test('initial alignment is tolerant but rejects ceiling and floor', () {
    List<double> pose(double elevation) {
      final a = elevation * m.pi / 180;
      return [1, 0, 0, 0, -m.sin(a), -m.cos(a), 0, m.cos(a), -m.sin(a)];
    }

    expect(cameraElevation(pose(30)), closeTo(30, .0001));
    expect(cameraElevation(pose(-30)), closeTo(-30, .0001));
    expect(canFixSphereStart(pose(12)), isTrue);
    expect(canFixSphereStart(pose(-12)), isTrue);
    expect(canFixSphereStart(pose(30)), isFalse);
    expect(canFixSphereStart(pose(-30)), isFalse);
    expect(horizontalStartTarget(pose(12)).pitch, 0);
    expect(directionCue(0, -.5), SphereCue.up);
    expect(directionCue(0, .5), SphereCue.down);
    expect(directionCue(-.7, .1), SphereCue.left);
    expect(directionCue(.7, -.1), SphereCue.right);
  });
  test('horizontal panoramas reject incomplete or absent turn; first lap only',
      () {
    final spin = SpinCapture();
    expect(spin.panoramaPositions(5000, 24), isNull);
    for (var i = 0; i <= 35; i++) {
      spin.add(i * 100, i * 10.0);
    }
    expect(spin.panoramaPositions(3500, 24), isNull);
    for (var i = 36; i <= 72; i++) {
      spin.add(i * 100, i * 10.0);
    }
    final p = spin.panoramaPositions(7200, 24)!;
    expect(p.length, 24);
    expect(p.last, closeTo(345 / 720, .001));
  });
}
