import 'tour_viewer.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';
import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';

import 'ad_immersive_media.dart';
import 'spin_recording.dart';

class AdSpinCameraPage extends StatefulWidget {
  const AdSpinCameraPage({super.key, this.panorama = false});
  final bool panorama;

  @override
  State<AdSpinCameraPage> createState() => _AdSpinCameraPageState();
}

class _AdSpinCameraPageState extends State<AdSpinCameraPage>
    with WidgetsBindingObserver {
  static const _rotation = EventChannel('mercadoscentral/spin');
  CameraController? _camera;
  Future<void> _cameraWork = Future<void>.value();
  StreamSubscription<dynamic>? _sensor;
  Timer? _ticker;
  SpinRecording? _session;
  int? _pointer;
  bool _foreground = true;
  bool _accepted = false;
  String? _cameraError;
  List<XFile> _frames = [];
  bool _possiblyShort = false;
  bool get _review => _frames.isNotEmpty;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _startCamera();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      if (_foreground) return;
      _foreground = true;
      if (!_review) _startCamera();
    } else if (_camera != null ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden ||
        state == AppLifecycleState.detached) {
      _foreground = false;
      _stopCamera();
      if (mounted) setState(() {});
    }
  }

  void _stopTracking() {
    _ticker?.cancel();
    _ticker = null;
    unawaited(_sensor?.cancel());
    _sensor = null;
  }

  void _stopCamera() {
    _session?.release(cancel: true);
    _session = null;
    _pointer = null;
    _stopTracking();
    final camera = _camera;
    _camera = null;
    if (camera != null) _cameraWork = _cameraWork.then((_) => _release(camera));
  }

  void _begin(int pointer) {
    final camera = _camera;
    if (camera == null || !_foreground || _session != null || _review) return;
    final session = SpinRecording(panorama: widget.panorama);
    setState(() {
      _session = session;
      _pointer = pointer;
    });
    _cameraWork = _cameraWork.then((_) => _record(camera, session));
  }

  void _end(int pointer, {bool cancel = false}) {
    if (pointer != _pointer) return;
    _pointer = null;
    _stopTracking();
    _session?.release(cancel: cancel);
    setState(() {});
  }

  void _track(SpinRecording session) {
    if (_session != session || !mounted || session.released) return;
    if (defaultTargetPlatform == TargetPlatform.android) {
      _sensor = _rotation.receiveBroadcastStream().listen((value) {
        if (value is num) session.heading(value.toDouble());
      }, onError: (Object _) {
        // The recording remains usable without heading information.
      });
    }
    _ticker = Timer.periodic(const Duration(milliseconds: 150), (_) {
      if (mounted && _session == session) setState(() {});
    });
    setState(() {});
  }

  Future<void> _record(CameraController camera, SpinRecording session) async {
    List<XFile> files = [];
    var failed = false;
    try {
      files = await session.run(camera, () => _track(session));
    } catch (error) {
      debugPrint('Could not create spin: $error');
      failed = true;
    }
    if (!mounted || _session != session || !_foreground || camera != _camera) {
      for (final file in files) {
        unawaited(discardSpinFile(file));
      }
      return;
    }
    _stopTracking();
    setState(() {
      _session = null;
      _pointer = null;
      if (!session.cancelled) {
        _frames = files;
        final degrees = session.degrees;
        _possiblyShort = degrees != null && degrees < 330;
      }
    });
    if (session.cancelled) {
      for (final file in files) {
        unawaited(discardSpinFile(file));
      }
      return;
    }
    if (_review) {
      _stopCamera();
      return;
    }
    final short = session.tooShort && session.released;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
          content: Text(widget.panorama &&
                  !short &&
                  (session.degrees ?? 0) < 360
              ? context.tr(
                  "Vuelta incompleta o sin sensor. Repite hasta llegar a 360°.",
                  "Incomplete turn or missing sensor. Retry until 360°.")
              : short
                  ? context.tr('Mantén pulsado el botón durante la vuelta.',
                      'Hold the button for the entire turn.')
                  : context.tr(
                      'No se pudo preparar el giro. Inténtalo otra vez.',
                      'Could not prepare the spin. Try again.'))));
    if (failed) {
      _stopCamera();
      _startCamera();
    }
  }

  void _restart() {
    for (final file in _frames) {
      unawaited(discardSpinFile(file));
    }
    setState(() {
      _frames = [];
      _possiblyShort = false;
    });
    _startCamera();
  }

  void _startCamera() {
    if (_cameraError != null) setState(() => _cameraError = null);
    _cameraWork = _cameraWork.then((_) async {
      if (!mounted || !_foreground || _camera != null) return;

      CameraController? controller;
      try {
        final cameras = await availableCameras();
        if (!mounted || !_foreground) return;
        if (cameras.isEmpty) throw CameraException('NoCamera', null);
        final camera = cameras.firstWhere(
          (camera) => camera.lensDirection == CameraLensDirection.back,
          orElse: () => cameras.first,
        );
        controller = CameraController(
          camera,
          ResolutionPreset.high,
          enableAudio: false,
        );
        await controller.initialize();
        try {
          await controller.setFlashMode(FlashMode.off);
        } on CameraException {
          // Some camera modules have no flash control.
        }
        if (!mounted || !_foreground) {
          await _release(controller);
          return;
        }
        setState(() => _camera = controller);
      } catch (error) {
        if (controller != null) await _release(controller);
        if (mounted && _foreground) {
          setState(
            () => _cameraError =
                error is CameraException ? error.code : 'CameraError',
          );
        }
      }
    });
  }

  Future<void> _release(CameraController camera) async {
    try {
      await camera.dispose();
    } catch (error) {
      debugPrint('Could not close 360 camera: $error');
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _stopCamera();
    if (!_accepted) {
      for (final file in _frames) {
        unawaited(discardSpinFile(file));
      }
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final camera = _camera;
    final preparing = _session?.released ?? false;
    return Scaffold(
      appBar: AppBar(
          title: Text(widget.panorama
              ? context.tr('Panorámica 360°', '360° panorama')
              : _review
                  ? context.tr('Revisar giro 360°', 'Review 360° spin')
                  : context.tr('Cámara 360°', '360° camera'))),
      body: SafeArea(
        child: _review
            ? _preview()
            : Column(children: [
                Expanded(
                  child: ColoredBox(
                    color: Colors.black,
                    child: Center(
                        child: camera == null
                            ? _placeholder()
                            : preparing
                                ? const CircularProgressIndicator(
                                    color: Colors.white)
                                : CameraPreview(camera)),
                  ),
                ),
                if (preparing)
                  Padding(
                      padding: const EdgeInsets.all(20),
                      child: Text(context.tr(
                          'Preparando la vista previa…', 'Preparing preview…')))
                else if (camera != null)
                  _controls(),
              ]),
      ),
    );
  }

  Widget _preview() {
    return Column(children: [
      Expanded(
          child: widget.panorama
              ? TourViewer(points: [
                  TourPoint.local(
                      context.tr('Panorámica', 'Panorama'), _frames.single),
                ])
              : SpinViewer(
                  autoPlay: !MediaQuery.disableAnimationsOf(context),
                  frames: [
                    for (final file in _frames) FileImage(File(file.path))
                  ],
                )),
      if (_possiblyShort)
        Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Text(
                context.tr(
                    'El sensor detectó una vuelta parcial. Revisa ambos lados.',
                    'The sensor detected a partial turn. Check both sides.'),
                textAlign: TextAlign.center)),
      Text(context.tr('¿Está listo?', 'Ready to continue?'),
          style: Theme.of(context).textTheme.titleMedium),
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Wrap(alignment: WrapAlignment.center, spacing: 12, children: [
          TextButton(
              onPressed: _restart,
              child: Text(context.tr('Repetir', 'Retake'))),
          FilledButton.icon(
              icon: const Icon(Icons.check),
              onPressed: () {
                if (_accepted) return;
                _accepted = true;
                Navigator.pop(context, _frames);
              },
              label: Text(context.tr('Usar vista', 'Use view'))),
        ]),
      ),
    ]);
  }

  Widget _controls() {
    final session = _session;
    final pressed = session != null;
    final degrees = session?.degrees;
    final guidance = session == null && widget.panorama
        ? context.tr(
            'Desde un punto fijo, mantén pulsado y gira despacio hacia la derecha. Mantén el teléfono vertical y nivelado.',
            'Stand still, hold and turn slowly to the right. Keep the phone upright and level.')
        : session == null
            ? context.tr(
                'Centra el producto. Mantén pulsado el botón y da una vuelta.',
                'Center the item. Hold the button and walk around it once.')
            : !session.recording
                ? context.tr('Preparando la cámara… Mantén pulsado.',
                    'Starting the camera… Keep holding.')
                : (degrees ?? 0) >= (widget.panorama ? 360 : 350)
                    ? context.tr('Ya puedes soltar para revisar el giro.',
                        'Release to review the spin.')
                    : context.tr('Suelta al volver al punto de partida.',
                        'Release when you return to the starting point.');
    final label = session == null
        ? context.tr('Mantén pulsado', 'Press and hold')
        : !session.recording
            ? context.tr('Iniciando…', 'Starting…')
            : degrees == null
                ? context.tr('Grabando · ${session.elapsed ~/ 1000} s',
                    'Recording · ${session.elapsed ~/ 1000} s')
                : context.tr('Grabando · ≈$degrees°', 'Recording · ≈$degrees°');
    final color = pressed
        ? const Color(0xffb42318)
        : Theme.of(context).colorScheme.primary;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text(guidance, textAlign: TextAlign.center),
        const SizedBox(height: 10),
        Semantics(
          button: true,
          label: pressed
              ? context.tr('Finalizar y revisar', 'Stop and review')
              : context.tr('Iniciar captura 360°', 'Start 360° capture'),
          onTap: () => pressed ? _end(-1) : _begin(-1),
          child: Listener(
            key: const ValueKey('spin-hold'),
            behavior: HitTestBehavior.opaque,
            onPointerDown: (event) => _begin(event.pointer),
            onPointerUp: (event) => _end(event.pointer),
            onPointerCancel: (event) => _end(event.pointer, cancel: true),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 120),
              constraints: const BoxConstraints(minHeight: 60, maxWidth: 320),
              decoration: BoxDecoration(
                  color: color, borderRadius: BorderRadius.circular(32)),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child:
                  Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                Icon(
                    pressed
                        ? Icons.fiber_manual_record
                        : Icons.videocam_outlined,
                    color: Colors.white,
                    size: 28),
                const SizedBox(width: 10),
                Flexible(
                    child: Text(label,
                        style: const TextStyle(
                            color: Colors.white,
                            fontSize: 17,
                            fontWeight: FontWeight.w600))),
              ]),
            ),
          ),
        ),
      ]),
    );
  }

  Widget _placeholder() {
    final error = _cameraError;
    if (error == null) return const CircularProgressIndicator();
    final message = switch (error) {
      'CameraAccessDenied' ||
      'CameraAccessDeniedWithoutPrompt' ||
      'CameraAccessRestricted' =>
        context.tr(
          'Permite el acceso a la cámara en los ajustes del teléfono.',
          'Allow camera access in your phone settings.',
        ),
      'NoCamera' => context.tr(
          'Este dispositivo no tiene una cámara disponible.',
          'This device has no available camera.',
        ),
      _ => context.tr(
          'No se pudo abrir la cámara.',
          'Could not open the camera.',
        ),
    };

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            message,
            style: const TextStyle(color: Colors.white),
            textAlign: TextAlign.center,
          ),
          TextButton(
            onPressed: _startCamera,
            child: Text(context.tr('Reintentar', 'Try again')),
          ),
        ],
      ),
    );
  }
}
