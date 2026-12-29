import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mercadocentral_app/features/home/widgets/featured_banner.dart';

void main() {
  testWidgets('horizontal showcase and swipe', (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: FeaturedBanner(ads: [
        {'id': 1, 'titulo': 'House for sale', 'precio': 185000},
        {'id': 2, 'titulo': 'Car for sale', 'precio': 7500},
      ])),
    ));
    final banner = find.byKey(const ValueKey('featured-banner'));
    final size = tester.getSize(banner);
    expect(size.width / size.height, greaterThan(2));
    expect(find.text('Recently added'), findsOneWidget);
    expect(find.text('View listing'), findsOneWidget);
    expect(find.text('House for sale'), findsOneWidget);
    await tester.drag(banner, const Offset(-310, 0));
    await tester.pumpAndSettle();
    expect(find.text('Car for sale'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
