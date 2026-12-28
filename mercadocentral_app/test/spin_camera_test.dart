import 'dart:io';
import 'dart:async';
import 'package:mercadocentral_app/features/ads/widgets/sphere_guide.dart';

import 'package:camera_platform_interface/camera_platform_interface.dart';
import 'package:flutter/material.dart';
import 'dart:math' as math;
import 'package:mercadocentral_app/features/ads/widgets/ad_spin_camera_page.dart';
import 'package:mercadocentral_app/features/ads/widgets/sphere_camera_page.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';
import 'package:mercadocentral_app/features/ads/widgets/ad_media_editor.dart';

class _Camera extends CameraPlatform {
  final directory = Directory.systemTemp.createTempSync('spin-test-');
  final bytes =
      File('assets/images/logo-mercado-central.jpeg').readAsBytesSync();
  int photos = 0;
  int starts = 0;
  int stops = 0;
  int extracted = 0;
  bool fail = false;
  Duration startDelay = Duration.zero;
  int releases = 0;

  @override
  Future<List<CameraDescription>> availableCameras() async => [
        const CameraDescription(
            name: 'Back',
            lensDirection: CameraLensDirection.back,
            sensorOrientation: 90),
      ];

  @override
  Future<int> createCameraWithSettings(
      CameraDescription cameraDescription, MediaSettings mediaSettings) async {
    expectSync(mediaSettings.enableAudio, isFalse);
    return 1;
  }

  @override
  Stream<DeviceOrientationChangedEvent> onDeviceOrientationChanged() =>
      const Stream.empty();

  @override
  Stream<CameraInitializedEvent> onCameraInitialized(int cameraId) =>
      Stream.value(const CameraInitializedEvent(
          1, 1280, 720, ExposureMode.auto, false, FocusMode.auto, false));

  @override
  Future<void> initializeCamera(int cameraId,
      {ImageFormatGroup imageFormatGroup = ImageFormatGroup.unknown}) async {}

  @override
  Future<void> lockCaptureOrientation(
      int cameraId, DeviceOrientation orientation) async {}

  @override
  Future<void> setFlashMode(int cameraId, FlashMode mode) async {
    expectSync(mode, FlashMode.off);
  }

  @override
  Widget buildPreview(int cameraId) => const ColoredBox(color: Colors.black);

  @override
  Future<XFile> takePicture(int cameraId) async {
    final f = File('${directory.path}/sphere-${++photos}.jpg')
      ..writeAsBytesSync(bytes);
    return XFile(f.path);
  }

  @override
  Future<void> startVideoCapturing(VideoCaptureOptions options) async {
    starts++;
    if (startDelay != Duration.zero) await Future<void>.delayed(startDelay);
  }

  @override
  Future<XFile> stopVideoRecording(int cameraId) async {
    final file = File('${directory.path}/clip-${++stops}.mp4')
      ..writeAsBytesSync([1]);
    return XFile(file.path);
  }

  Future<List<String>> decode(MethodCall call) async {
    expectSync(call.method, 'extract');
    expectSync(File(call.arguments['path'] as String).existsSync(), isTrue);
    final positions = (call.arguments['positions'] as List).cast<double>();
    expectSync(positions.length, 24);
    expectSync(positions.first, 0.0);
    expectSync(positions.last, lessThan(1.0));
    for (var i = 1; i < positions.length; i++) {
      expectSync(positions[i], greaterThan(positions[i - 1]));
    }
    if (fail) throw PlatformException(code: 'spin_decode');
    extracted++;
    return List.generate(call.arguments['panorama'] == true ? 1 : 24, (i) {
      final file = File('${directory.path}/view-$extracted-$i.jpg')
        ..writeAsBytesSync(bytes);
      return file.path;
    });
  }

  @override
  Future<void> dispose(int cameraId) async {
    releases++;
  }
}

void main() {
  testWidgets('Sphere gives visible tilt feedback then fixes start',
      (tester) async {
    final original = CameraPlatform.instance;
    final camera = _Camera();
    CameraPlatform.instance = camera;
    final messenger = tester.binding.defaultBinaryMessenger;
    late MockStreamHandlerEventSink sensor;
    messenger.setMockMethodCallHandler(
        const MethodChannel('mercadoscentral/sphere'),
        (call) async => call.method == 'lens' ? [1.0, 1.3] : null);
    messenger
        .setMockStreamHandler(const EventChannel('mercadoscentral/spherePose'),
            MockStreamHandler.inline(onListen: (_, events) {
      sensor = events;
    }));
    addTearDown(() {
      CameraPlatform.instance = original;
      messenger.setMockMethodCallHandler(
          const MethodChannel('mercadoscentral/sphere'), null);
      messenger.setMockStreamHandler(
          const EventChannel('mercadoscentral/spherePose'), null);
      camera.directory.deleteSync(recursive: true);
    });
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(const MaterialApp(
        supportedLocales: [Locale('es'), Locale('en')],
        locale: Locale('es'),
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: SphereCameraPage()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    void aim(double degrees) {
      final a = degrees * math.pi / 180;
      sensor.success([
        1.0,
        0.0,
        0.0,
        0.0,
        -math.sin(a),
        -math.cos(a),
        0.0,
        math.cos(a),
        -math.sin(a)
      ]);
    }

    FilledButton startButton() => tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Fijar inicio'));
    aim(-30);
    await tester.pump();
    await tester.pump();
    expect(
        find.text('Sube el teléfono hasta mirar al frente.'), findsOneWidget);
    expect(startButton().onPressed, isNull);
    expect(find.byKey(const ValueKey('sphere-reticle')), findsOneWidget);
    aim(30);
    await tester.pump();
    await tester.pump();
    expect(
        find.text('Baja el teléfono hasta mirar al frente.'), findsOneWidget);
    expect(startButton().onPressed, isNull);
    aim(10);
    await tester.pump();
    await tester.pump();
    expect(find.text('Inicio disponible. Pulsa Fijar inicio.'), findsOneWidget);
    expect(startButton().onPressed, isNotNull);
    // Silence from the pose stream must invalidate the green confirmation.
    await tester.pump(const Duration(milliseconds: 600));
    expect(find.text('Esperando sensor de orientación…'), findsOneWidget);
    expect(startButton().onPressed, isNull);
    aim(10);
    await tester.pump();
    await tester.pump();
    expect(startButton().onPressed, isNotNull);
    await tester.tap(find.text('Fijar inicio'));
    await tester.pump();
    expect(find.text('Capturar punto'), findsOneWidget);
    expect(
        tester
            .widget<FilledButton>(
                find.widgetWithText(FilledButton, 'Capturar punto'))
            .onPressed,
        isNull);
    aim(0);
    await tester.pump();
    await tester.pump();
    expect(find.text('¡Alineado! Captura este punto.'), findsOneWidget);
    expect(
        tester
            .widget<FilledButton>(
                find.widgetWithText(FilledButton, 'Capturar punto'))
            .onPressed,
        isNotNull);
    await tester.pumpWidget(const SizedBox());
  });
  for (final draftPreview in [false, true]) {
  testWidgets(
      'Full sphere repairs coverage and retries joining (draft=$draftPreview)',
      (tester) async {
    final original = CameraPlatform.instance;
    final camera = _Camera();
    CameraPlatform.instance = camera;
    final messenger = tester.binding.defaultBinaryMessenger;
    const method = MethodChannel('mercadoscentral/sphere');
    const lens = [3.0, 3.0];
    final plan = sphereTargets(0, lens);
    final repair = const SphereTarget(.4, .2);
    late MockStreamHandlerEventSink sensor;
    var closureCalls = 0;
    var composeCalls = 0;
    String? pendingSession;
    var firstPaths = <String>[];
    final pending = Completer<Map<String, Object>>();
    messenger.setMockMethodCallHandler(method, (call) async {
      switch (call.method) {
        case 'lens':
          return lens;
        case 'inspectPhoto':
          return true;
        case 'verifyClosure':
          closureCalls++;
          return false;
        case 'compose':
          composeCalls++;
          final frames = (call.arguments['frames'] as List).cast<Map>();
          final paths = frames.map((f) => f['path'] as String).toList();
          if (composeCalls == 1) {
            expect(paths.length, plan.length);
            firstPaths = paths;
            pendingSession = call.arguments['session'] as String;
            return await pending.future;
          }
          if (composeCalls == 2) {
            expect(paths.take(firstPaths.length).toList(), firstPaths);
            expect(paths.length, plan.length + 1);
            throw PlatformException(code: 'compose_processing');
          }
          if (composeCalls == 3) {
            expect(call.arguments['compact'], isTrue);
            expect(paths.take(firstPaths.length).toList(), firstPaths);
            throw PlatformException(code: 'photo_decode', details: 2);
          }
          expect(paths.length, plan.length + 1);
          expect(paths[2], isNot(firstPaths[2]));
          expect(paths.where((p) => firstPaths.contains(p)).length,
              plan.length - 1);
          final output = File('${camera.directory.path}/result.jpg')
            ..writeAsBytesSync(camera.bytes);
          return {'status': 'complete', 'path': output.path,
            'weakViews': draftPreview ? plan.length ~/ 3 : 0};
        default:
          throw PlatformException(code: 'unknown');
      }
    });
    messenger
        .setMockStreamHandler(const EventChannel('mercadoscentral/spherePose'),
            MockStreamHandler.inline(onListen: (_, events) {
      sensor = events;
    }));
    addTearDown(() {
      CameraPlatform.instance = original;
      messenger.setMockMethodCallHandler(method, null);
      messenger.setMockStreamHandler(
          const EventChannel('mercadoscentral/spherePose'), null);
      camera.directory.deleteSync(recursive: true);
    });
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(const MaterialApp(
        supportedLocales: [Locale('es'), Locale('en')],
        locale: Locale('es'),
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: SphereCameraPage()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    Future<void> aim(SphereTarget t) async {
      final y = t.yaw, p = t.pitch;
      sensor.success([
        math.cos(y),
        -math.sin(p) * math.sin(y),
        -math.cos(p) * math.sin(y),
        -math.sin(y),
        -math.sin(p) * math.cos(y),
        -math.cos(p) * math.cos(y),
        0.0,
        math.cos(p),
        -math.sin(p)
      ]);
      await tester.pump();
      await tester.pump();
    }

    Future<void> tap(String text) async {
      final button = find.widgetWithText(FilledButton, text);
      expect(button, findsOneWidget);
      expect(tester.widget<FilledButton>(button).onPressed, isNotNull,
          reason: text);
      await tester.tap(button);
      await tester.pump();
      await tester.pump();
      // File deletion is asynchronous on the real filesystem.
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pump();
    }

    await aim(plan.first);
    await tap('Fijar inicio');
    for (final t in plan) {
      await aim(t);
      await tap('Capturar punto');
    }
    expect(camera.photos, plan.length);
    await aim(plan.first);
    await tap('Verificar cierre');
    expect(closureCalls, 1);
    expect(composeCalls, 0);
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Comprueba el cierre'), findsOneWidget);
    expect(find.byType(Image), findsNWidgets(2));
    expect(camera.directory.listSync().length, plan.length + 1);
    await tester.tap(find.text('Repetir cierre'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.runAsync(() async {
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });
    await tester.pump();
    expect(find.textContaining('Cierre no confirmado'), findsOneWidget);
    expect(composeCalls, 0);
    expect(camera.directory.listSync().length, plan.length);
    await aim(plan.first);
    await tap('Verificar cierre');
    expect(closureCalls, 2);
    expect(composeCalls, 0);
    await tester.pump(const Duration(milliseconds: 300));
    await tap('Confirmar mismo lugar');
    await tester.pump(const Duration(milliseconds: 300));
    expect(composeCalls, 1);
    expect(find.textContaining('Uniendo imágenes:'), findsOneWidget);
    await messenger.handlePlatformMessage(
        method.name,
        const StandardMethodCodec().encodeMethodCall(MethodCall(
            'composeProgress',
            {'session': pendingSession, 'value': .65, 'stage': 'project'})),
        (_) {});
    await tester.pump();
    expect(find.text('Uniendo imágenes: 65%'), findsOneWidget);
    expect(find.text('Comprobando techo, piso y paredes'), findsOneWidget);
    pending.complete({
      'status': 'missing',
      'coverage': .97,
      'missingPixels': 100,
      'yaw': repair.yaw,
      'pitch': repair.pitch
    });
    await tester.pump();
    await tester.pump();
    expect(find.text('Cobertura: 97.0%'), findsOneWidget);
    expect(find.textContaining('${plan.length}/${plan.length + 1}'),
        findsOneWidget);
    expect(firstPaths.every((p) => File(p).existsSync()), isTrue);
    await aim(repair);
    await tap('Capturar zona faltante');
    expect(composeCalls, 2);
    expect(find.text('Reintentar a 2048 px'), findsOneWidget);
    expect(find.text('Guardar ZIP'), findsOneWidget);
    await tester.tap(find.byTooltip('Ver fotos'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.text('Foto 1 de ${plan.length + 1}'), findsOneWidget);
    await tester.tap(find.byTooltip('Siguiente'));
    await tester.pump();
    expect(find.text('Foto 2 de ${plan.length + 1}'), findsOneWidget);
    // The app uses Spanish localization; avoid the English tooltip used by pageBack().
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('Reintentar a 2048 px'), findsOneWidget);
    expect(closureCalls, 2);
    expect(firstPaths.every((p) => File(p).existsSync()), isTrue);
    await tap('Reintentar a 2048 px');
    expect(composeCalls, 3);
    expect(find.textContaining('Repite solo el punto 3.'), findsOneWidget);
    await aim(plan[2]);
    await tap('Capturar zona faltante');
    expect(composeCalls, 4);
    expect(closureCalls, 2);
    expect(find.text('Usar vista'), draftPreview ? findsNothing : findsOneWidget);
    if (draftPreview) {
      expect(find.textContaining('Vista de prueba.'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Ver fotos'), findsOneWidget);
    }
    expect(camera.photos, plan.length + 4);
    expect(
        firstPaths.where((p) => File(p).existsSync()).length, plan.length - 1);
    await tester.pumpWidget(const SizedBox());
  });
  }
  for (final scenario in [
    'turn',
    'panorama',
    'no sensor',
    'partial',
    'cancel',
    'tap',
    'restart',
    'decode failure',
    'background',
    'slow startup'
  ]) {
    final timed = scenario == 'no sensor';
    testWidgets('Hold and release: $scenario', (tester) async {
      final original = CameraPlatform.instance;
      final camera = _Camera();
      CameraPlatform.instance = camera;
      addTearDown(() {
        CameraPlatform.instance = original;
        camera.directory.deleteSync(recursive: true);
      });
      late MockStreamHandlerEventSink signal;
      final messenger = tester.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(
          const MethodChannel('mercadoscentral/spinFrames'), camera.decode);
      messenger.setMockStreamHandler(
        const EventChannel('mercadoscentral/spin'),
        MockStreamHandler.inline(onListen: (_, events) {
          signal = events;
        }),
      );
      // Exercise the actual editor and the camera on a compact screen.
      tester.view.physicalSize =
          timed ? const Size(740, 360) : const Size(360, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final draft = AdMediaDraft({
        'fotos_360': [
          'https://test.invalid/one.jpg',
          'https://test.invalid/two.jpg'
        ],
      });
      await tester.pumpWidget(MaterialApp(
        locale: Locale(timed ? 'en' : 'es'),
        supportedLocales: const [Locale('es'), Locale('en')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: Scaffold(
            body: SingleChildScrollView(
                child: scenario == 'panorama'
                    ? Builder(
                        builder: (context) => TextButton(
                            onPressed: () async {
                              final files = await Navigator.push<List<XFile>>(
                                  context,
                                  MaterialPageRoute(
                                      builder: (_) => const AdSpinCameraPage(
                                          panorama: true)));
                              if (files != null)
                                draft.tour = [
                                  TourPoint.local('Punto 1', files.single)
                                ];
                            },
                            child: const Text('Legacy panorama test')))
                    : AdMediaEditor(draft: draft, enabled: true))),
      ));
      await tester.pumpAndSettle();
      if (scenario == 'panorama') {
        await tester.tap(find.text('Legacy panorama test'));
      } else {
        await tester.tap(find.text(
            timed ? 'Edit interactive view' : 'Editar vista interactiva'));
        await tester.pumpAndSettle();
        await tester
            .tap(find.text(timed ? 'Product spin' : 'Giro de producto'));
        await tester.pumpAndSettle();
        await tester.tap(find.text(timed ? '360° camera' : 'Cámara 360°'));
      }
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pump();
      final hold = find.byKey(const ValueKey('spin-hold'));
      expect(hold, findsOneWidget);
      expect(camera.starts, 0);
      if (scenario == 'slow startup') {
        camera.startDelay = const Duration(milliseconds: 600);
      }
      final finger = await tester.startGesture(tester.getCenter(hold));
      await tester.pump();
      expect(camera.starts, 1);
      expect(camera.stops, 0);
      if (scenario == 'tap' || scenario == 'slow startup') {
        await tester.pump(const Duration(milliseconds: 50));
        await finger.up();
        await tester.pump(const Duration(seconds: 1));
        await tester.pump();
        expect(camera.stops, 1);
        expect(camera.extracted, 0);
        expect(draft.savedFrames, hasLength(2));
        expect(hold, findsOneWidget);
        return;
      }
      final steps = scenario == 'partial' ? 18 : 30;
      for (int i = 0; i <= steps; ++i) {
        if (!timed) signal.success(i * 12.0);
        await tester.pump(const Duration(milliseconds: 240));
      }
      expect(camera.stops, 0);
      expect(camera.extracted, 0);
      expect(find.text('¿Está listo?'), findsNothing);
      if (scenario == 'cancel' || scenario == 'background') {
        if (scenario == 'cancel') {
          await finger.cancel();
        } else {
          tester.binding
              .handleAppLifecycleStateChanged(AppLifecycleState.paused);
          await tester.pump();
          await finger.up();
          tester.binding
              .handleAppLifecycleStateChanged(AppLifecycleState.resumed);
        }
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        expect(camera.stops, 1);
        expect(camera.extracted, 0);
        expect(draft.frames, isEmpty);
        expect(hold, findsOneWidget);
        return;
      }
      final other = await tester.startGesture(tester.getCenter(hold));
      await other.up();
      await tester.pump();
      expect(camera.stops, 0);
      camera.fail = scenario == 'decode failure';
      await finger.moveBy(const Offset(0, -120));
      await finger.up();
      await tester.pump();
      await tester.pump();
      expect(camera.stops, 1);
      expect(draft.savedFrames, hasLength(2));
      expect(draft.frames, isEmpty);
      if (camera.fail) {
        expect(camera.extracted, 0);
        expect(hold, findsOneWidget);
        return;
      }
      expect(camera.extracted, 1);
      expect(camera.releases, 1);
      if (scenario == 'panorama') {
        expect(find.text('Panorámica 360°'), findsOneWidget);
        expect(find.text('Desliza para mirar alrededor'), findsOneWidget);
        await tester.tap(find.text('Usar vista'));
        await tester.pumpAndSettle();
        expect(draft.tour.single.file!.name, 'view-1-0.jpg');
        expect(draft.savedFrames, hasLength(2));
        return;
      }
      expect(find.text(timed ? 'Review 360° spin' : 'Revisar giro 360°'),
          findsOneWidget);
      expect(find.text(timed ? 'Ready to continue?' : '¿Está listo?'),
          findsOneWidget);
      expect(find.textContaining('vuelta parcial'),
          scenario == 'partial' ? findsOneWidget : findsNothing);
      await tester.pump(const Duration(milliseconds: 180));
      expect(find.text('2 / 24'), findsOneWidget);
      if (scenario == 'restart') {
        await tester.tap(find.text('Repetir'));
        await tester.pump();
        await tester.pump();
        expect(hold, findsOneWidget);
        expect(draft.savedFrames, hasLength(2));
        final retry = await tester.startGesture(tester.getCenter(hold));
        await tester.pump();
        await tester.pump(const Duration(seconds: 8));
        await retry.up();
        await tester.pump();
        await tester.pump();
        expect(camera.extracted, 2);
      }
      await tester.tap(find.text(timed ? 'Use view' : 'Usar vista'));
      await tester.pumpAndSettle();
      expect(draft.frames, hasLength(24));
      expect(draft.savedFrames, isEmpty);
      expect(draft.frames.last.name, 'view-${camera.extracted}-23.jpg');
      await tester.tap(find.text(timed ? 'Preview 360°' : 'Ver 360°'));
      await tester.pumpAndSettle();
      expect(find.text('1 / 24'), findsOneWidget);
      await tester.tap(find.byIcon(Icons.chevron_right));
      await tester.pump();
      expect(find.text('2 / 24'), findsOneWidget);
    });
  }
}
