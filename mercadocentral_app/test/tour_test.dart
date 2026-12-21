import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';
import 'package:mercadocentral_app/features/ads/widgets/ad_immersive_media.dart';
import 'package:mercadocentral_app/features/ads/widgets/ad_media_editor.dart';
import 'package:mercadocentral_app/features/ads/widgets/tour_viewer.dart';
import 'package:mercadocentral_app/features/planes/plan_limits.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

Widget show(Widget child) => MaterialApp(
      locale: const Locale('es'),
      supportedLocales: const [Locale('es'), Locale('en')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      home: Scaffold(body: child),
    );

void main() {
  const spin = ['https://test.invalid/one.jpg', 'https://test.invalid/two.jpg'];
  final saved = {
    'fotos_360': spin,
    AdMediaDraft.tourKey: [
      for (final label in ['Entrada', 'Pasillo', 'Cajas'])
        {'nombre': label, 'url': 'https://test.invalid/$label.jpg'},
    ],
  };
  test('Save and reopen a tour with legacy views', () async {
    final client = SupabaseClient('https://test.invalid', 'test');
    addTearDown(client.dispose);
    final draft = AdMediaDraft(saved);
    final attrs = <String, dynamic>{};
    await AdMediaUpload(client, 'test').apply(draft, attrs);
    expect(attrs, saved);
    final loaded = AdMediaDraft(jsonDecode(jsonEncode(attrs)));
    expect(loaded.tour.last.label, 'Cajas');
    loaded.tour.clear();
    await AdMediaUpload(client, 'test').apply(loaded, attrs);
    expect(attrs, {'fotos_360': spin});
  });
  test('Expired or free ads keep their data without unlocking edits', () {
    expect(
        PlanLimits.canEditInteractive(
            {'featured_plan': 'free', 'selected_plan': 'premium'}),
        isFalse);
    expect(
        PlanLimits.canEditInteractive({
          'selected_plan': 'premium',
          'featured_until': '2020-01-01T00:00:00Z'
        }),
        isFalse);
    expect(
        TourPoint.parse([
          null,
          {'nombre': 'test', 'url': 'file:///tmp/file'}
        ]),
        isEmpty);
  });
  testWidgets('Optional single entry across paid categories', (tester) async {
    for (final plan in [
      'free',
      'basico',
      'premium',
      'destacado',
      'top',
      'unknown'
    ]) {
      final enabled = PlanLimits.canEditInteractive(
          {'selected_plan': plan, 'categoria': 'Supermercado'});
      await tester.pumpWidget(
          show(AdMediaEditor(draft: AdMediaDraft(), enabled: enabled)));
      expect(find.text('Agregar vista interactiva'),
          ['free', 'unknown'].contains(plan) ? findsNothing : findsOneWidget);
    }
  });
  testWidgets('Public detail shows both old spin and new tour', (tester) async {
    await tester.pumpWidget(show(AdImmersiveMedia(attributes: saved)));
    expect(find.text('360°'), findsOneWidget);
    expect(find.text('Recorrido 360°'), findsOneWidget);
    await tester.pumpWidget(
        show(const AdImmersiveMedia(attributes: {'fotos_360': spin})));
    expect(find.text('360°'), findsOneWidget);
    expect(find.text('Recorrido 360°'), findsNothing);
  });
  testWidgets(
      'One tour entry opens one spherical capture and accepts a single point',
      (tester) async {
    final draft = AdMediaDraft();
    draft.tour = [
      TourPoint.local('Interior',
          XFile(File('assets/images/hero-portada.jpg').absolute.path))
    ];
    await tester.pumpWidget(show(AdMediaEditor(draft: draft, enabled: true)));
    await tester.tap(find.text('Editar vista interactiva'));
    await tester.pumpAndSettle();
    expect(find.text('Recorrido 360°'), findsOneWidget);
    expect(find.text('Panorámica 360°'), findsNothing);
    expect(find.text('360° rápido'), findsNothing);
    await tester.tap(find.text('Recorrido 360°'));
    await tester.pumpAndSettle();
    expect(find.text('Capturar punto 360°'), findsOneWidget);
    expect(find.text('Panorámica horizontal'), findsNothing);
    expect(find.text('Esfera 360° (prueba)'), findsNothing);
    expect(find.text('Importar panorama'), findsOneWidget);
    await tester.tap(find.text('Vista previa'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 450));
    expect(find.byType(TourViewer), findsOneWidget);
    await tester.tap(find.text('Usar vista'));
    await tester.pumpAndSettle();
    expect(draft.tour.single.label, 'Interior');
    expect(find.text('Puntos: 1'), findsOneWidget);
  });
  testWidgets('Preview, navigate and accept a supermarket tour',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final draft = AdMediaDraft();
    final image = File('assets/images/hero-portada.jpg').absolute.path;
    draft.tour = [
      for (final label in ['Entrada', 'Pasillo', 'Cajas'])
        TourPoint.local(label, XFile(image))
    ];
    await tester.pumpWidget(show(AdMediaEditor(draft: draft, enabled: true)));
    await tester.tap(find.text('Editar vista interactiva'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Recorrido 360°'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).first, 'Puerta');
    await tester.tap(find.text('Vista previa'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 450));
    expect(find.byType(TourViewer), findsOneWidget);
    expect(find.text('1/3 · Puerta'), findsOneWidget);
    expect(draft.tour.first.label, 'Entrada');
    for (final label in ['Pasillo', 'Cajas', 'Pasillo']) {
      await tester.tap(find.byTooltip(label));
      await tester.pump();
      expect(find.textContaining('· $label'), findsOneWidget);
    }
    await tester.tap(find.text('Usar vista'));
    await tester.pumpAndSettle();
    expect(draft.tour.first.label, 'Puerta');
    expect(find.text('Puntos: 3'), findsOneWidget);
  });
}
