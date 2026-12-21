import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';
import 'sphere_guide.dart';
import 'spin_recording.dart';
import 'tour_viewer.dart';

class SphereCameraPage extends StatefulWidget {
  const SphereCameraPage({super.key});
  @override
  State<SphereCameraPage> createState() => _SphereCameraPageState();
}

class _SphereCameraPageState extends State<SphereCameraPage>
    with WidgetsBindingObserver {
  static const api = MethodChannel('mercadoscentral/sphere');
  static const events = EventChannel('mercadoscentral/spherePose');
  CameraController? camera;
  StreamSubscription? subscription;
  Timer? sensorTimeout;
  List<double>? pose, lens;
  List<SphereTarget> targets = [];
  final frames = <Map<String, Object>>[];
  double origin = 0;
  bool busy = false, closed = false, failed = false;
  XFile? output;
  String? error, phase, composeSession;
  double? processingProgress, coverage;
  int initialCount = 0, missingPixels = 0;
  int? replaceIndex;
  bool closureVerified = false;
  bool closureComparisonOpen = false;
  bool sharingDiagnostic = false;
  bool get needsRepair =>
      replaceIndex != null ||
      (initialCount > 0 &&
          frames.length >= initialCount &&
          frames.length < targets.length);
  bool get canCompose =>
      closureVerified &&
      frames.length == targets.length &&
      replaceIndex == null &&
      frames.isNotEmpty;
  SphereTarget? get target => targets.isEmpty
      ? null
      : replaceIndex != null
          ? targets[replaceIndex!]
          : frames.length < targets.length
              ? targets[frames.length]
              : closureVerified
                  ? null
                  : targets.first;
  SphereTarget? get guideTarget =>
      target ??
      (targets.isEmpty && pose != null ? horizontalStartTarget(pose!) : null);
  bool get startReady => fresh && pose != null && canFixSphereStart(pose!);
  bool get closing =>
      targets.isNotEmpty &&
      frames.length == targets.length &&
      replaceIndex == null &&
      !closureVerified;
  bool get fresh => pose != null;
  bool get aligned =>
      fresh &&
      pose != null &&
      target != null &&
      cameraDistance(pose!, target!) < .055;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    api.setMethodCallHandler((call) async {
      if (call.method != 'composeProgress' || !mounted || closed) return;
      final args = call.arguments;
      if (args is! Map ||
          args['session'] != composeSession ||
          phase != 'compose') return;
      final value = args['value'];
      if (value is num && value.isFinite) {
        setState(() => processingProgress = value.toDouble().clamp(0.0, 1.0));
      }
    });
    open();
  }

  Future<void> open() async {
    CameraController? c;
    try {
      final cameras = await availableCameras();
      final back = cameras
          .firstWhere((c) => c.lensDirection == CameraLensDirection.back);
      final optics =
          await api.invokeListMethod<double>('lens', {'id': back.name});
      if (optics == null ||
          optics.length != 2 ||
          optics.any((v) => !v.isFinite || v < .2 || v > 4)) {
        throw StateError('Lens unavailable');
      }
      c = CameraController(back, ResolutionPreset.high, enableAudio: false);
      await c.initialize();
      await c.lockCaptureOrientation(DeviceOrientation.portraitUp);
      if (!mounted || closed) {
        await c.dispose();
        return;
      }
      setState(() {
        camera = c;
        lens = optics;
      });
      subscription = events.receiveBroadcastStream().listen((value) {
        if (value is! List ||
            value.length != 9 ||
            !mounted ||
            closed ||
            value.any((v) => v is! num || !v.isFinite)) return;
        setState(() {
          pose = value.map((v) => (v as num).toDouble()).toList();
        });
        sensorTimeout?.cancel();
        sensorTimeout = Timer(const Duration(milliseconds: 500), () {
          if (mounted && !closed) setState(() => pose = null);
        });
      }, onError: (Object _) {
        if (mounted) setState(() => failed = true);
      }, onDone: () {
        if (mounted) setState(() => failed = true);
      });
    } catch (_) {
      await c?.dispose();
      if (mounted) setState(() => failed = true);
    }
  }

  void start() {
    if (!startReady || lens == null) {
      if (mounted) setState(() {});
      return;
    }
    origin = horizontalStartTarget(pose!).yaw;
    final plan = sphereTargets(origin, lens!);
    if (plan.length > 120) {
      setState(() => failed = true);
      return;
    }
    setState(() {
      targets = plan;
      initialCount = plan.length;
      error = null;
    });
  }

  String diagnostic(String code) {
    switch (code) {
      case 'photo_unavailable':
        return context.tr('No se encuentra una fotografía guardada.',
            'A saved photo could not be found.');
      case 'photo_decode':
        return context.tr(
            'No se pudo leer la fotografía.', 'The photo could not be read.');
      case 'photo_orientation':
        return context.tr(
            'La fotografía no quedó vertical. Vuelve a tomarla con el teléfono vertical.',
            'The photo was not portrait. Retake it with the phone upright.');
      case 'photo_pose':
        return context.tr('Falta la orientación de esa fotografía.',
            'The orientation of that photo is missing.');
      case 'closure_first_invalid':
        return context.tr(
            'La primera fotografía no se puede leer. Repite solo el punto inicial.',
            'The first photo cannot be read. Retake only the starting point.');
      case 'closure_last_invalid':
        return context.tr(
            'No se pudo leer la foto de cierre. Repite solo el cierre.',
            'The closing photo could not be read. Retake only the closing photo.');
      case 'closure_processing':
        return context.tr(
            'No se pudo comprobar el cierre. Tus fotos se conservan; inténtalo otra vez.',
            'Closure could not be checked. Your photos are retained; retry.');
      case 'sphere_registration':
        return context.tr('No se pudo alinear visualmente todas las fotos. Comparte los originales para diagnóstico; no se generará una esfera deformada.', 'Not all photos could be visually aligned. Share the originals for diagnosis; no distorted sphere will be generated.');
      case 'sphere_engine':
        return context.tr('El motor OpenCV no está disponible en este dispositivo.', 'The OpenCV engine is unavailable on this device.');
      case 'sphere_memory':
        return context.tr(
            'El dispositivo se quedó sin memoria al unir las imágenes.',
            'The device ran out of memory while joining the images.');
      case 'compose_processing':
        return context.tr(
            'Falló el procesamiento de imágenes. Tus fotografías siguen guardadas en esta captura.',
            'Image processing failed. Your photos are retained in this capture.');
      default:
        return context.tr(
            'No se pudo tomar o procesar la fotografía. Intenta de nuevo.',
            'The photo could not be captured or processed. Retry.');
    }
  }

  Future<void> _compose() async {
    if (!canCompose) return;
    final session = DateTime.now().microsecondsSinceEpoch.toString();
    setState(() {
      phase = 'compose';
      composeSession = session;
      processingProgress = 0;
      error = null;
    });
    try {
      final result = await api.invokeMapMethod<String, dynamic>('compose', {
        'frames': frames,
        'lens': lens,
        'origin': origin,
        'session': session,
      });
      if (!mounted || closed) {
        final path = result?['path'];
        if (path is String) await discardSpinFile(XFile(path));
        return;
      }
      if (result?['status'] == 'complete' && result?['path'] is String) {
        setState(() {
          output = XFile(result!['path'] as String);
          coverage = 1;
          missingPixels = 0;
        });
      } else if (result?['status'] == 'missing') {
        final yaw = result?['yaw'], pitch = result?['pitch'];
        final fraction = result?['coverage'],
            missing = result?['missingPixels'];
        if (yaw is! num ||
            pitch is! num ||
            fraction is! num ||
            missing is! int ||
            !yaw.isFinite ||
            !pitch.isFinite ||
            !fraction.isFinite ||
            pitch.abs() > math.pi / 2 ||
            fraction < 0 ||
            fraction >= 1 ||
            missing <= 0) {
          throw const FormatException('Invalid coverage result');
        }
        setState(() {
          coverage = fraction.toDouble();
          missingPixels = missing;
          if (targets.length < 120) {
            targets.add(SphereTarget(yaw.toDouble(), pitch.toDouble()));
            error = context.tr(
                'Falta una zona. Sigue la mira para tomar solo la foto adicional.',
                'One area is missing. Follow the guide to take only the additional photo.');
          } else {
            error = context.tr(
                'Se alcanzó el límite de 120 fotos y aún falta cobertura. No se generará una esfera incompleta.',
                'The 120-photo limit was reached with incomplete coverage. No incomplete sphere will be generated.');
          }
        });
      } else {
        throw const FormatException('Unexpected compose result');
      }
    } on PlatformException catch (e) {
      if (!mounted || closed) return;
      setState(() {
        final index = e.details;
        if (index is int && index >= 0 && index < frames.length) {
          replaceIndex = index;
          error = context.tr('Repite solo el punto ${index + 1}. ',
                  'Retake only point ${index + 1}. ') +
              diagnostic(e.code);
        } else {
          error = diagnostic(e.code);
        }
      });
    } catch (_) {
      if (mounted && !closed)
        setState(() => error = diagnostic('compose_processing'));
    } finally {
      if (mounted && !closed)
        setState(() {
          phase = null;
          composeSession = null;
          processingProgress = null;
        });
    }
  }

  Future<void> retryCompose() async {
    if (busy || !canCompose) return;
    setState(() => busy = true);
    try {
      await _compose();
    } finally {
      if (mounted && !closed) setState(() => busy = false);
    }
  }

  /// Called only after the closure photo passed the pose and decode checks.
  /// A visual mismatch is not evidence of a wrong pose by itself.
  Future<bool> confirmClosureVisually(String first, String last) async {
    closureComparisonOpen = true;
    try {
      final accepted = await showDialog<bool>(
        context: context,
        useRootNavigator: false,
        barrierDismissible: false,
        builder: (dialog) {
          Widget comparison(String title, String path) => Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(title, textAlign: TextAlign.center),
                    const SizedBox(height: 8),
                    AspectRatio(
                      aspectRatio: 3 / 4,
                      child: Image.file(
                        File(path),
                        fit: BoxFit.contain,
                        cacheWidth: 480,
                        errorBuilder: (_, __, ___) => const Icon(
                          Icons.broken_image_outlined,
                          size: 32,
                        ),
                      ),
                    ),
                  ],
                ),
              );
          return AlertDialog(
            title: Text(context.tr('Comprueba el cierre', 'Check closure')),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(context.tr(
                    'El sensor confirmó la posición. La comparación automática no pudo confirmar la imagen. ¿Las dos fotos muestran el mismo lugar?',
                    'The sensor confirmed the position. Automatic image matching was inconclusive. Do both photos show the same place?',
                  )),
                  const SizedBox(height: 16),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      comparison(context.tr('Inicio', 'Start'), first),
                      const SizedBox(width: 12),
                      comparison(context.tr('Cierre', 'Closure'), last),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(context.tr(
                    'Confirma solo si reconoces el mismo lugar. Si no, repite únicamente el cierre.',
                    'Confirm only if you recognize the same place. Otherwise retake only the closure.',
                  )),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialog, false),
                child: Text(context.tr('Repetir cierre', 'Retake closure')),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(dialog, true),
                child: Text(context.tr(
                    'Confirmar mismo lugar', 'Confirm same place')),
              ),
            ],
          );
        },
      );
      return accepted == true && mounted && !closed;
    } finally {
      closureComparisonOpen = false;
    }
  }

  Future<void> capture() async {
    if (busy || !aligned || camera == null) return;
    final before = List<double>.of(pose!);
    final expected = target!;
    final isClosing = closing;
    final replacing = replaceIndex;
    setState(() {
      busy = true;
      phase = 'capture';
      error = null;
    });
    XFile? photo;
    try {
      photo = await camera!.takePicture();
      if (!mounted || closed) {
        await discardSpinFile(photo);
        return;
      }
      if (!fresh ||
          pose == null ||
          cameraDistance(pose!, expected) > .07 ||
          List.generate(9, (i) => (before[i] - pose![i]).abs())
                  .reduce(math.max) >
              .055) {
        await discardSpinFile(photo);
        photo = null;
        setState(() => error = context.tr(
            'Mantén el celular quieto y repite este punto.',
            'Hold the phone still and retry this point.'));
        return;
      }
      final valid =
          await api.invokeMethod<bool>('inspectPhoto', {'path': photo.path});
      if (valid != true) throw PlatformException(code: 'photo_decode');
      if (!mounted || closed) {
        await discardSpinFile(photo);
        return;
      }
      if (isClosing) {
        setState(() => phase = 'closure');
        final match = await api.invokeMethod<bool>('verifyClosure', {
          'first': frames.first['path'],
          'last': photo.path,
        });
        // Only a genuine negative comparison can be overridden. Native
        // validation/processing errors still use the existing recovery path.
        if (match == null) throw PlatformException(code: 'closure_processing');
        final accepted = match ||
            (mounted && !closed &&
                await confirmClosureVisually(
                    frames.first['path']! as String, photo.path));
        await discardSpinFile(photo);
        photo = null;
        if (!mounted || closed) return;
        if (!accepted) {
          setState(() => error = context.tr(
              'Cierre no confirmado. Apunta al primer lugar y repite solo el cierre. Las demás fotografías se conservan.',
              'Closure not confirmed. Aim at the original spot and retake only the closure. Other photos are retained.'));
          return;
        }
        setState(() => closureVerified = true);
        await _compose();
      } else {
        final frame = <String, Object>{'path': photo.path, 'matrix': before};
        if (replacing != null) {
          final old = XFile(frames[replacing]['path']! as String);
          setState(() {
            frames[replacing] = frame;
            replaceIndex = null;
            if (replacing == 0) closureVerified = false;
          });
          photo = null;
          await discardSpinFile(old);
        } else {
          setState(() => frames.add(frame));
          photo = null;
        }
        if (canCompose) await _compose();
      }
    } on PlatformException catch (e) {
      if (photo != null) await discardSpinFile(photo);
      if (mounted && !closed)
        setState(() {
          if (e.code == 'closure_first_invalid') {
            replaceIndex = 0;
            closureVerified = false;
          }
          error = diagnostic(e.code);
        });
    } catch (_) {
      if (photo != null) await discardSpinFile(photo);
      if (mounted && !closed) setState(() => error = diagnostic('capture'));
    } finally {
      if (mounted && !closed)
        setState(() {
          busy = false;
          phase = null;
        });
    }
  }

  Future<void> confirmReset() async {
    if (frames.isEmpty) {
      reset();
      return;
    }
    final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
              title: Text(
                  context.tr('¿Reiniciar la captura?', 'Restart capture?')),
              content: Text(context.tr(
                  'Se perderán las ${frames.length} fotos de esta captura.',
                  'The ${frames.length} photos from this capture will be lost.')),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(dialog, false),
                    child: Text(context.tr('Cancelar', 'Cancel'))),
                FilledButton(
                    onPressed: () => Navigator.pop(dialog, true),
                    child: Text(context.tr('Reiniciar', 'Restart'))),
              ],
            ));
    if (confirmed == true && mounted) reset();
  }

  void reset() {
    for (final f in frames) {
      unawaited(discardSpinFile(XFile(f['path']! as String)));
    }
    frames.clear();
    if (output != null) unawaited(discardSpinFile(output!));
    setState(() {
      targets = [];
      initialCount = 0;
      replaceIndex = null;
      closureVerified = false;
      coverage = null;
      missingPixels = 0;
      output = null;
      error = null;
    });
  }

  Future<void> exportDiagnostic() async {
    if (busy || frames.isEmpty) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(context.tr('Compartir originales', 'Share originals')),
        content: Text(context.tr('El ZIP contiene tus fotografías y sus orientaciones. No se envía automáticamente: tú eliges el destinatario.', 'The ZIP contains your photos and their orientations. Nothing is uploaded automatically: you choose the recipient.')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialog, false), child: Text(context.tr('Cancelar', 'Cancel'))),
          FilledButton(onPressed: () => Navigator.pop(dialog, true), child: Text(context.tr('Preparar ZIP', 'Prepare ZIP'))),
        ],
      ),
    );
    if (confirmed != true || !mounted || closed) return;
    sharingDiagnostic = true;
    setState(() => busy = true);
    try {
      final path = await api.invokeMethod<String>('exportCapture', {'frames': frames, 'lens': lens, 'origin': origin});
      if (path == null) throw StateError('Missing archive');
      if (!mounted || closed) return;
      await SharePlus.instance.share(ShareParams(files: [XFile(path)], text: 'Mercados Central V29 · diagnóstico 360°'));
    } catch (_) {
      if (mounted && !closed) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(context.tr('No se pudo preparar el ZIP.', 'Unable to prepare ZIP.'))));
    } finally {
      sharingDiagnostic = false;
      if (mounted && !closed) setState(() => busy = false);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (sharingDiagnostic) return;
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused) {
      if (!closed && mounted) {
        closed = true;
        final navigator = Navigator.of(context);
        // The comparison is a route on this navigator; close it first.
        if (closureComparisonOpen) navigator.pop(false);
        navigator.pop();
      }
    }
  }

  @override
  void dispose() {
    closed = true;
    WidgetsBinding.instance.removeObserver(this);
    sensorTimeout?.cancel();
    api.setMethodCallHandler(null);
    unawaited(subscription?.cancel());
    unawaited(camera?.dispose());
    for (final f in frames) {
      unawaited(discardSpinFile(XFile(f['path']! as String)));
    }
    if (output != null) unawaited(discardSpinFile(output!));
    super.dispose();
  }

  Offset? get marker {
    final guide = guideTarget;
    if (!fresh || pose == null || guide == null || lens == null) return null;
    final p = pose!, d = guide.direction;
    final x = p[0] * d[0] + p[3] * d[1] + p[6] * d[2];
    final y = p[1] * d[0] + p[4] * d[1] + p[7] * d[2];
    final z = -(p[2] * d[0] + p[5] * d[1] + p[8] * d[2]);
    if (z < .05) return Offset(x >= 0 ? 1 : -1, -y.clamp(-1.0, 1.0));
    return Offset((x / z / (lens![0] / 2)).clamp(-1.0, 1.0),
        (-y / z / (lens![1] / 2)).clamp(-1.0, 1.0));
  }

  @override
  Widget build(BuildContext context) {
    final c = camera;
    final t = target;
    final m = marker;
    final initial = targets.isEmpty;
    final ready = initial ? startReady : aligned;
    final cue = m == null ? null : directionCue(m.dx, m.dy);
    final elevation = pose == null ? 0.0 : cameraElevation(pose!);
    final String guidance;
    if (canCompose) {
      guidance = context.tr('Cierre verificado. Las fotografías se conservan.',
          'Closure verified. Photos are retained.');
    } else if (!fresh || pose == null) {
      guidance = context.tr('Esperando sensor de orientación…',
          'Waiting for orientation sensor…');
    } else if (initial) {
      guidance = startReady
          ? context.tr('Inicio disponible. Pulsa Fijar inicio.',
              'Start ready. Tap Set start.')
          : elevation > 0
              ? context.tr('Baja el teléfono hasta mirar al frente.',
                  'Lower the phone until it faces forward.')
              : context.tr('Sube el teléfono hasta mirar al frente.',
                  'Raise the phone until it faces forward.');
    } else if (aligned) {
      guidance = context.tr(
          '¡Alineado! Captura este punto.', 'Aligned! Capture this point.');
    } else {
      guidance = switch (cue) {
        SphereCue.left => context.tr('Gira a la izquierda', 'Turn left'),
        SphereCue.right => context.tr('Gira a la derecha', 'Turn right'),
        SphereCue.up => context.tr('Apunta más arriba', 'Aim higher'),
        SphereCue.down => context.tr('Apunta más abajo', 'Aim lower'),
        null =>
          context.tr('Busca el punto de captura', 'Find the capture point'),
      };
    }
    final guideColor = ready ? Colors.greenAccent : Colors.redAccent;
    final IconData cueIcon = switch (cue) {
      SphereCue.left => Icons.arrow_back,
      SphereCue.right => Icons.arrow_forward,
      SphereCue.up => Icons.arrow_upward,
      SphereCue.down => Icons.arrow_downward,
      null => Icons.adjust,
    };

    return Scaffold(
        appBar: AppBar(title: Text(context.tr('Captura 360°', '360° capture')), actions: [
          if (frames.isNotEmpty) IconButton(onPressed: busy ? null : exportDiagnostic, icon: const Icon(Icons.file_download_outlined), tooltip: context.tr('Compartir originales', 'Share originals')),
        ]),
        body: SafeArea(
            child: output != null
                ? Column(children: [
                    Expanded(
                        child: TourViewer(
                            points: [TourPoint.local('360°', output!)])),
                    Text(context.tr(
                        'Revisa techo, piso y uniones antes de usar.',
                        'Check ceiling, floor and seams before using.')),
                    Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                      TextButton(
                          onPressed: reset,
                          child: Text(context.tr('Repetir', 'Retake'))),
                      FilledButton(
                          onPressed: () {
                            final f = output!;
                            output = null;
                            Navigator.pop(context, [f]);
                          },
                          child: Text(context.tr('Usar vista', 'Use view')))
                    ])
                  ])
                : Column(children: [
                    Expanded(
                        child: ColoredBox(
                            color: Colors.black,
                            child: Center(
                                child: failed
                                    ? Text(
                                        context.tr(
                                            'Cámara o sensor no compatible.',
                                            'Camera or sensor unavailable.'),
                                        style: const TextStyle(
                                            color: Colors.white))
                                    : c == null
                                        ? const CircularProgressIndicator()
                                        : CameraPreview(c,
                                            child: Stack(
                                                alignment: Alignment.center,
                                                children: [
                                                  // Center and target share the preview
                                                  // coordinate space; labels never rely
                                                  // on color alone.
                                                  Center(
                                                    child: Container(
                                                      key: const ValueKey(
                                                          'sphere-reticle'),
                                                      width: 56,
                                                      height: 56,
                                                      decoration: BoxDecoration(
                                                        shape: BoxShape.circle,
                                                        border: Border.all(
                                                            color: guideColor,
                                                            width: 3),
                                                      ),
                                                      child: Icon(
                                                          ready
                                                              ? Icons.check
                                                              : Icons.add,
                                                          color: guideColor,
                                                          size: 30),
                                                    ),
                                                  ),
                                                  if (m != null && !ready)
                                                    Align(
                                                      alignment: Alignment(
                                                          m.dx * .85,
                                                          m.dy * .85),
                                                      child: Icon(Icons.adjust,
                                                          color: Colors
                                                              .amberAccent,
                                                          size: 40),
                                                    ),
                                                  if (m != null && !ready)
                                                    Align(
                                                      alignment:
                                                          const Alignment(
                                                              0, .30),
                                                      child: DecoratedBox(
                                                        decoration: BoxDecoration(
                                                            color:
                                                                Colors.black54,
                                                            borderRadius:
                                                                BorderRadius
                                                                    .circular(
                                                                        30)),
                                                        child: Padding(
                                                          padding:
                                                              const EdgeInsets
                                                                  .all(8),
                                                          child: Icon(cueIcon,
                                                              color:
                                                                  Colors.white,
                                                              size: 32),
                                                        ),
                                                      ),
                                                    ),
                                                ]))))),
                    Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(children: [
                          Text(
                              targets.isEmpty
                                  ? context.tr(
                                      'No cambies de lugar. Mantén el teléfono vertical y apunta al frente.',
                                      'Stay in one place. Keep the phone upright and aim forward.')
                                  : canCompose
                                      ? context.tr(
                                          'Cierre confirmado. Puedes reintentar la unión sin tomar otra foto.',
                                          'Closure confirmed. Retry joining without taking another photo.')
                                      : needsRepair
                                          ? context.tr(
                                              'Foto adicional: sigue la mira. No repitas las fotos anteriores.',
                                              'Additional photo: follow the guide. Do not repeat earlier photos.')
                                          : closing
                                              ? context.tr(
                                                  'Vuelve al punto inicial para verificar el cierre. Esta foto no se agrega a la esfera.',
                                                  'Return to the start to verify closure. This photo is not added to the sphere.')
                                              : context.tr(
                                                  'Sigue la flecha y mantén el teléfono quieto.',
                                                  'Follow the arrow and hold the phone still.'),
                              textAlign: TextAlign.center),
                          if (targets.isNotEmpty) ...[
                            LinearProgressIndicator(
                                value: frames.length /
                                    (targets.length +
                                        (closureVerified ? 0 : 1))),
                            Text(
                                '${frames.length}/${targets.length} · ${replaceIndex != null ? context.tr("Repetir punto", "Retake point") : needsRepair ? context.tr("Cobertura adicional", "Extra coverage") : closing ? context.tr("Cierre", "Closure") : canCompose ? context.tr("Cierre verificado", "Closure verified") : t == null ? "360°" : (t.pitch > .1 ? context.tr("Techo", "Ceiling") : t.pitch < -.1 ? context.tr("Piso", "Floor") : context.tr("Paredes", "Walls"))}'),
                            if (coverage != null && missingPixels > 0)
                              Text(context.tr(
                                  'Cobertura: ${math.min(99.9, coverage! * 100).toStringAsFixed(1)}%',
                                  'Coverage: ${math.min(99.9, coverage! * 100).toStringAsFixed(1)}%')),
                          ],
                          if (!failed && c != null && !busy && !canCompose)
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 6),
                              child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Icon(
                                        ready
                                            ? Icons.check_circle
                                            : Icons.adjust,
                                        color: ready
                                            ? Colors.green.shade700
                                            : Colors.red.shade700),
                                    const SizedBox(width: 6),
                                    Flexible(
                                        child: Text(guidance,
                                            key: const ValueKey(
                                                'sphere-guidance'),
                                            textAlign: TextAlign.center,
                                            style: TextStyle(
                                                fontWeight: FontWeight.w600,
                                                color: ready
                                                    ? Colors.green.shade800
                                                    : Colors.red.shade800))),
                                  ]),
                            ),
                          if (error != null)
                            Text(error!, textAlign: TextAlign.center),
                          if (busy) ...[
                            LinearProgressIndicator(
                                value: phase == 'compose'
                                    ? processingProgress
                                    : null),
                            Text(phase == 'compose'
                                ? context.tr(
                                    'Uniendo imágenes: ${((processingProgress ?? 0) * 100).round()}%',
                                    'Joining images: ${((processingProgress ?? 0) * 100).round()}%')
                                : phase == 'closure'
                                    ? context.tr('Comprobando el cierre…',
                                        'Checking closure…')
                                    : context.tr(
                                        'Guardando foto…', 'Saving photo…')),
                          ],
                          if (!failed)
                            FilledButton(
                                onPressed: busy || c == null
                                    ? null
                                    : targets.isEmpty
                                        ? startReady
                                            ? start
                                            : null
                                        : canCompose
                                            ? retryCompose
                                            : aligned
                                                ? capture
                                                : null,
                                child: Text(targets.isEmpty
                                    ? context.tr('Fijar inicio', 'Set start')
                                    : canCompose
                                        ? context.tr(
                                            'Reintentar unión', 'Retry joining')
                                        : closing
                                            ? context.tr('Verificar cierre',
                                                'Verify closure')
                                            : needsRepair
                                                ? context.tr(
                                                    'Capturar zona faltante',
                                                    'Capture missing area')
                                                : context.tr('Capturar punto',
                                                    'Capture point'))),
                          if (targets.isNotEmpty && !busy)
                            TextButton(
                                onPressed: confirmReset,
                                child: Text(context.tr(
                                    'Reiniciar captura', 'Restart capture')))
                        ]))
                  ])));
  }
}
