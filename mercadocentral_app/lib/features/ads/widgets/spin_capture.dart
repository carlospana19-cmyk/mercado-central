/// Unwrap relative camera headings. Time and angle are independent of how
/// quickly a device can save JPEGs. Neither is a condition for releasing.
class SpinCapture {
  final _track = <({int ms, double angle})>[];
  double? _last;
  double _turn = 0;
  double _peak = 0;
  bool _gap = false;

  void add(int ms, double heading) {
    if (!heading.isFinite || ms < 0) return;
    if (_track.isNotEmpty) {
      if (ms < _track.last.ms) return;
      final delta = (heading - _last! + 180) % 360 - 180;
      if (ms - _track.last.ms > 1200 || delta.abs() > 60) _gap = true;
      _turn += delta;
    }
    _last = heading;
    if (_turn.abs() > _peak.abs()) _peak = _turn;
    _track.add((ms: ms, angle: _turn));
  }

  int? degrees(int ms) {
    if (_track.length < 2 ||
        _gap ||
        _track.first.ms > 1000 ||
        ms - _track.last.ms > 1200) {
      return null;
    }
    return _peak.abs().round().clamp(0, 360);
  }

  /// Panoramas must record a complete first lap; unlike object spins,
  /// incomplete or missing tracking cannot fall back to uniform video time.
  List<double>? panoramaPositions(int durationMs, int views) {
    if (degrees(durationMs) != 360 ||
        _peak.abs() < 360 ||
        _track.first.ms > 500) {
      return null;
    }
    final direction = _peak.sign;
    var j = 0;
    final result = <double>[];
    for (var i = 0; i < views; i++) {
      final target = i * 360.0 / views;
      while (j < _track.length && _track[j].angle * direction < target) {
        j++;
      }
      if (j == _track.length) return null;
      final b = _track[j];
      double time = b.ms.toDouble();
      if (j > 0) {
        final a = _track[j - 1];
        final delta = (b.angle - a.angle) * direction;
        if (delta <= 0 || delta > 30 || b.ms - a.ms > 700) return null;
        time = a.ms + (b.ms - a.ms) * (target - a.angle * direction) / delta;
      }
      final f = time / durationMs;
      if (!f.isFinite ||
          f < 0 ||
          f >= 1 ||
          (result.isNotEmpty && f <= result.last)) return null;
      result.add(f);
    }
    return result;
  }

  bool get turningLeft => _peak < 0;

  /// Use the first crossing of each angle to avoid duplicate views after
  /// pauses or backtracking. If tracking fails, sample the entire clip by time.
  List<double> positions(int durationMs, int views) {
    assert(durationMs > 0 && views > 1);
    List<double> uniform() => List.generate(views, (i) => i / views);
    if ((degrees(durationMs) ?? 0) < 330) return uniform();
    final direction = _peak.sign;
    final span = _peak.abs().clamp(0.0, 360.0);
    final result = <double>[0];
    var j = 1;
    for (var i = 1; i < views; i++) {
      final target = span * i / views;
      while (j < _track.length && _track[j].angle * direction < target) {
        j++;
      }
      if (j == _track.length) return uniform();
      final a = _track[j - 1];
      final b = _track[j];
      final fraction =
          (target - a.angle * direction) / ((b.angle - a.angle) * direction);
      final t = (a.ms + (b.ms - a.ms) * fraction) / durationMs;
      if (!t.isFinite || t >= 1 || t <= result.last) return uniform();
      result.add(t);
    }
    return result;
  }
}
