import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:clock/clock.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';

import 'spin_capture.dart';

Future<void> discardSpinFile(XFile file) async {
  try {
    await File(file.path).delete();
  } on FileSystemException catch (e) {
    debugPrint('Could not remove temporary spin file: $e');
  }
}

/// A single pointer owns a session. Releasing during startup, cancellation
/// and disposal all signal the same stop path, so a clip cannot keep recording.
class SpinRecording {
  SpinRecording({this.panorama = false});
  final bool panorama;
  static const _decoder = MethodChannel('mercadoscentral/spinFrames');
  static const _limit = AdMediaDraft.maxFrames;
  final _released = Completer<void>();
  final _watch = clock.stopwatch();
  final _track = SpinCapture();
  bool _cancelled = false;
  bool get cancelled => _cancelled;
  bool get released => _released.isCompleted;
  bool get recording => _watch.isRunning;
  int get elapsed => _watch.elapsedMilliseconds;
  int? get degrees => _track.degrees(elapsed);
  bool get tooShort => elapsed < 1000;

  void heading(double value) {
    if (recording) _track.add(elapsed, value);
  }

  void release({bool cancel = false}) {
    _cancelled |= cancel;
    if (released) return;
    _watch.stop();
    _released.complete();
  }

  Future<List<XFile>> run(
      CameraController camera, VoidCallback onStarted) async {
    if (released) return [];
    if (defaultTargetPlatform != TargetPlatform.android) {
      return _captureStills(camera, onStarted);
    }
    await camera.startVideoRecording();
    late XFile clip;
    try {
      if (!released) {
        _watch.start();
        onStarted();
        await _released.future;
      }
    } finally {
      clip = await camera.stopVideoRecording();
    }
    try {
      if (cancelled || tooShort) return [];
      final positions = panorama
          ? _track.panoramaPositions(elapsed, _limit)
          : _track.positions(elapsed, _limit);
      if (positions == null) return [];
      if (panorama && _track.turningLeft) {
        positions.setAll(0, positions.reversed.toList());
      }
      final paths = await _decoder.invokeListMethod<String>('extract', {
        'path': clip.path,
        'positions': positions,
        'panorama': panorama,
      });
      final files = [for (final path in paths ?? <String>[]) XFile(path)];
      if (files.length != (panorama ? 1 : _limit)) {
        await Future.wait(files.map(discardSpinFile));
        throw const FormatException('Incomplete spin');
      }
      return files;
    } finally {
      unawaited(discardSpinFile(clip));
    }
  }

  // Keep the still-photo fallback on platforms without the Android decoder.
  // Compact older samples as needed instead of stopping before release.
  Future<List<XFile>> _captureStills(
      CameraController camera, VoidCallback onStarted) async {
    final frames = <XFile>[];
    var interval = 400;
    try {
      _watch.start();
      onStarted();
      while (!released) {
        final start = elapsed;
        final photo = await camera.takePicture();
        frames.add(photo);
        final bytes = await photo.length();
        if (bytes <= 0 || bytes > 5242880) {
          throw const FormatException('Image size');
        }
        if (frames.length == _limit * 2) {
          for (var i = frames.length - 1; i > 0; i -= 2) {
            unawaited(discardSpinFile(frames.removeAt(i)));
          }
          interval *= 2;
        }
        if (!released) {
          await _released.future.timeout(
            Duration(
                milliseconds: (interval - elapsed + start).clamp(0, interval)),
            onTimeout: () {},
          );
        }
      }
      if (cancelled || tooShort || frames.length < 2) return [];
      final count = frames.length.clamp(2, _limit);
      final selected =
          List.generate(count, (i) => frames[i * frames.length ~/ count]);
      frames.removeWhere(selected.contains);
      return selected;
    } finally {
      await Future.wait(frames.map(discardSpinFile));
    }
  }
}
