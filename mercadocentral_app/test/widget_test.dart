import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'package:mercadocentral_app/main.dart';

void main() {
  testWidgets('App loads smoke test', (WidgetTester tester) async {
    // The real startup widget initializes auth before mounting the app.
    SharedPreferences.setMockInitialValues({});
    SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty();
    final storage = await Supabase.initialize(
      url: 'https://test.invalid',
      anonKey: 'widget-test',
      debug: false,
      authOptions: const FlutterAuthClientOptions(
        autoRefreshToken: false,
        detectSessionInUri: false,
        localStorage: EmptyLocalStorage(),
      ),
    );
    addTearDown(storage.dispose);
    await tester.pumpWidget(const MercadoCentralApp(startAtHome: false));

    // Verify that app loads (checking for login title)
    expect(find.byType(MaterialApp), findsOneWidget);
  });
}
