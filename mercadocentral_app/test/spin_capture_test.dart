import 'package:flutter_test/flutter_test.dart';
import 'package:mercadocentral_app/features/ads/widgets/spin_capture.dart';

void main() {
  for (final direction in [-1, 1]) {
    test('One continuous turn crossing north, direction $direction', () {
      final spin = SpinCapture();
      for (int i = 0; i <= 360; i++) {
        spin.add(40 * i, (179 + direction * i + 180) % 360 - 180.0);
      }
      expect(spin.degrees(14400), 360);
      final positions = spin.positions(14400, 24);
      expect(positions.length, 24);
      for (var i = 0; i < 24; ++i) {
        expect(positions[i], closeTo(i / 24, 0.00001));
      }
    });
  }
  test('Pausing or backtracking does not increase angular coverage', () {
    final spin = SpinCapture();
    for (var i = 0; i < 10; i++) {
      spin.add(i * 500, i.isEven ? 0 : 30);
    }
    expect(spin.degrees(4500), 30);
  });
  test('Sample by angle at variable speed and keep only the first lap', () {
    final spin = SpinCapture();
    var ms = 0;
    for (var i = 0; i <= 48; i++) {
      spin.add(ms, i * 15.0);
      ms += i < 12 ? 300 : 600;
    }
    final samples = spin.positions(ms - 600, 24);
    expect(samples[12], closeTo(3600 / (ms - 600), 0.0001));
    expect(samples.last, closeTo(10200 / (ms - 600), 0.0001));
    expect(spin.degrees(ms), 360);
  });
  test('Absent, missing or partial readings still yield a full clip preview',
      () {
    final spin = SpinCapture();
    final timed = List.generate(24, (i) => i / 24);
    expect(spin.positions(7300, 24), timed);
    spin.add(0, double.nan);
    for (int i = 0; i <= 216; i++) {
      spin.add(25 * i, i.toDouble());
    }
    expect(spin.degrees(5400), 216);
    expect(spin.positions(5400, 24), timed);
    expect(spin.degrees(7300), isNull);
    spin.add(7300, 360.0);
    expect(spin.positions(7300, 24), timed);
  });
}
