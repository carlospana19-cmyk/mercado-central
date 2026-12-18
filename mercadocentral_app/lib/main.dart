import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'core/config/app_config.dart';
import 'core/utils/session_guard.dart';
import 'features/publish/screens/upload_page.dart'; // UploadPage para publicar
import 'home_page.dart';
import 'login_page.dart';
import 'theme/mc_colores.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const _AppStartup());
}

Future<bool> _initializeApp() async {
  await initializeDateFormatting('es', null);
  try {
    await AppLanguage.instance.restore();
  } on Exception catch (error) {
    debugPrint('Could not restore app language: $error');
  }
  await Supabase.initialize(
    url: AppConfig.supabaseUrl,
    anonKey: AppConfig.supabaseAnonKey,
  );

  return SessionGuard.ensureFresh(Supabase.instance.client);
}

class _AppStartup extends StatefulWidget {
  const _AppStartup();

  @override
  State<_AppStartup> createState() => _AppStartupState();
}

class _AppStartupState extends State<_AppStartup> {
  late Future<bool> _startup;

  @override
  void initState() {
    super.initState();
    _start();
  }

  void _start() {
    _startup = _initializeApp();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<bool>(
      future: _startup,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.done &&
            snapshot.hasData) {
          return MercadoCentralApp(startAtHome: snapshot.requireData);
        }

        final failed = snapshot.connectionState == ConnectionState.done;
        return MaterialApp(
          debugShowCheckedModeBanner: false,
          title: AppConfig.appTitle,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(seedColor: Mc.naranja),
            useMaterial3: true,
          ),
          home: Scaffold(
            body: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (!failed) const CircularProgressIndicator(),
                    const SizedBox(height: 16),
                    Text(
                      failed
                          ? 'No pudimos iniciar Mercados Central.'
                          : 'Abriendo Mercados Central…',
                      textAlign: TextAlign.center,
                    ),
                    if (failed)
                      TextButton(
                        onPressed: () => setState(_start),
                        child: const Text('Reintentar'),
                      ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class MercadoCentralApp extends StatefulWidget {
  const MercadoCentralApp({super.key, required this.startAtHome});

  final bool startAtHome;

  @override
  State<MercadoCentralApp> createState() => _MercadoCentralAppState();
}

/// Registra el nombre de la ruta superior para el guard del listener global.
/// Las rutas sin nombre (pantallas empujadas con MaterialPageRoute) se
/// marcan como desconocidas para no heredar el nombre de la ruta anterior.
class _RouteTracker extends NavigatorObserver {
  String current = '/';
  void _update(String? name) => current = name ?? '';

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      _update(route.settings.name);

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      _update(previousRoute?.settings.name);

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) =>
      _update(newRoute?.settings.name);

  @override
  void didRemove(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      _update(previousRoute?.settings.name);
}

class _MercadoCentralAppState extends State<MercadoCentralApp> {
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();
  final _routeTracker = _RouteTracker();
  StreamSubscription<AuthState>? _authSubscription;

  @override
  void initState() {
    super.initState();
    // Listener global de sesión. SOLO reacciona a signedIn / signedOut:
    // initialSession y tokenRefreshed se ignoran a propósito para no
    // re-navegar a /home en cada refresh de token.
    _authSubscription =
        Supabase.instance.client.auth.onAuthStateChange.listen((data) {
      final navigator = _navigatorKey.currentState;
      if (navigator == null) return;

      if (data.event == AuthChangeEvent.signedIn) {
        // Guard: si ya estamos en /home, no re-navegar.
        if (_routeTracker.current != '/home') {
          navigator.pushNamedAndRemoveUntil('/home', (_) => false);
        }
      } else if (data.event == AuthChangeEvent.signedOut) {
        // Guard: si ya estamos en '/', no re-navegar.
        if (_routeTracker.current != '/') {
          navigator.pushNamedAndRemoveUntil('/', (_) => false);
        }
      }
    });
  }

  @override
  void dispose() {
    _authSubscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: AppLanguage.instance,
      builder: (context, child) => MaterialApp(
        locale: AppLanguage.instance.locale,
        supportedLocales: appLocales,
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        debugShowCheckedModeBanner: false,
        title: AppConfig.appTitle,
        navigatorKey: _navigatorKey,
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(seedColor: Mc.naranja),
          useMaterial3: true,
        ),
        navigatorObservers: [_routeTracker],
        // Auth gate: con sesión vigente la app abre directo en Home.
        initialRoute: widget.startAtHome ? '/home' : '/',
        routes: {
          '/': (context) => const LoginPage(),
          '/home': (context) => const HomePage(),
          '/upload': (context) => const UploadPage(),
        },
      ),
    );
  }
}
