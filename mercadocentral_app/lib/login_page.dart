import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'core/config/app_config.dart';
import 'core/utils/enlaces.dart';
import 'features/auth/paso_verificacion_otp.dart';
import 'theme/mc_colores.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> with WidgetsBindingObserver {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _isLoading = false;
  bool _ingresandoGoogle = false;
  Timer? _timerSinSesion;
  bool _obscurePassword = true;

  /// Muestra el paso de verificación con código OTP de 8 dígitos
  /// (showVerificationStep en auth-logic.js de la web). Tras verificar,
  /// la sesión normal de Supabase activa el listener global de main.dart,
  /// que lleva a /home sin cambios.
  Future<void> _abrirVerificacion() async {
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PasoVerificacionOtp(
          email: _emailController.text.trim(),
          password: _passwordController.text.trim(),
        ),
      ),
    );
  }

  /// El error de correo sin confirmar (login con cuenta nueva): code
  /// 'email_not_confirmed' o el mensaje HTTP 'Email not confirmed' — mismo
  /// criterio que isEmailNotConfirmed en auth-logic.js de la web.
  bool _esCorreoSinConfirmar(Object error) {
    final mensaje = error.toString().toLowerCase();
    return mensaje.contains('email_not_confirmed') ||
        mensaje.contains('email not confirmed');
  }

  Future<void> _signIn() async {
    setState(() => _isLoading = true);

    try {
      await Supabase.instance.client.auth.signInWithPassword(
        email: _emailController.text.trim(),
        password: _passwordController.text.trim(),
      );
      // La navegación a /home la hace el listener global del widget raíz
      // (AuthChangeEvent.signedIn). No navegar aquí para no duplicar rutas.
    } catch (e) {
      if (mounted) {
        // Correo sin confirmar: mostrar el paso de verificación (igual que
        // la web) en lugar del error crudo.
        if (_esCorreoSinConfirmar(e)) {
          setState(() => _isLoading = false);
          await _abrirVerificacion();
          return;
        }
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _signUp() async {
    final email = _emailController.text.trim();
    final password = _passwordController.text.trim();

    if (email.isEmpty || password.length < 8) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text(
                'Completa el correo y una contraseña de al menos 8 caracteres'),
            backgroundColor: Colors.red),
      );
      return;
    }

    setState(() => _isLoading = true);

    try {
      // Igual que handleRegister en auth-logic.js de la web: la fila de
      // profiles la crea el trigger on_auth_user_created con los metadatos
      // (nombre_negocio por defecto = prefijo del correo).
      final response = await Supabase.instance.client.auth.signUp(
        email: email,
        password: password,
        data: {'nombre_negocio': email.split('@')[0]},
      );

      if (!mounted) return;
      if (response.session == null) {
        // Registro con confirmación de correo: la web muestra el paso de
        // verificación con el código enviado al correo.
        setState(() => _isLoading = false);
        await _abrirVerificacion();
        return;
      }
      // Con sesión inmediata (confirmación desactivada) el listener global
      // reacciona al evento signedIn y abre /home.
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _resetPassword() async {
    final email = _emailController.text.trim();
    if (email.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: AppText('Escribe tu correo para recuperar la contraseña', "Enter your email to reset your password"),
            backgroundColor: Colors.orange),
      );
      return;
    }
    try {
      await Supabase.instance.client.auth.resetPasswordForEmail(email);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
              content: AppText('Te enviamos el enlace de recuperación', "We sent you a password reset link"),
              backgroundColor: Colors.green),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  Future<void> _googleSignIn() async {
    setState(() {
      _isLoading = true;
      _ingresandoGoogle = true;
    });

    try {
      final launched = await Supabase.instance.client.auth.signInWithOAuth(
        OAuthProvider.google,
        redirectTo: 'mercadoscentral://login-callback',
      );
      if (!launched) throw Exception('No se pudo abrir el inicio de sesión.');
      // Éxito: la capa "Ingresando…" permanece hasta que el listener global
      // reemplace esta ruta por /home. Solo se quita en error (abajo) o si
      // el usuario vuelve sin sesión (ver didChangeAppLifecycleState).
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoading = false;
          _ingresandoGoogle = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
              content: Text('Error con Google: $e'),
              backgroundColor: Colors.red),
        );
      }
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed || !_ingresandoGoogle) return;
    // Al volver del navegador el deep link con la sesión puede tardar un
    // momento. Si pasado ese margen no hay sesión (usuario canceló el
    // flujo), se quita la capa para no dejarlo bloqueado.
    _timerSinSesion?.cancel();
    _timerSinSesion = Timer(const Duration(seconds: 15), () {
      if (!mounted || !_ingresandoGoogle) return;
      if (Supabase.instance.client.auth.currentSession == null) {
        setState(() {
          _isLoading = false;
          _ingresandoGoogle = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: AppText('El ingreso no se completó, intenta de nuevo', "Sign-in failed. Please try again"),
          ),
        );
      }
    });
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timerSinSesion?.cancel();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Widget _capaIngresando() {
    return const Positioned.fill(
      child: ColoredBox(
        color: Colors.white,
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(color: Mc.naranja),
              SizedBox(height: 16),
              AppText(
                'Ingresando…', "Signing in…",
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  color: Mc.texto,
                  decoration: TextDecoration.none,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: Stack(
        children: [
          SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 420),
                  child: Column(
                    children: [
                      Center(
                        child: Image.asset(
                          'assets/images/logo-mercado-central.jpeg',
                          height: 140,
                          fit: BoxFit.contain,
                        ),
                      ),
                      const SizedBox(height: 24),
                      const AppText(
                        'Bienvenido', "Welcome",
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 28,
                          fontWeight: FontWeight.bold,
                          color: Mc.texto,
                        ),
                      ),
                      const SizedBox(height: 4),
                      const AppText(
                        'Tu plataforma de clasificados', "Your online marketplace",
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 14, color: Mc.grisSuave),
                      ),
                      const SizedBox(height: 32),
                      TextField(
                        controller: _emailController,
                        keyboardType: TextInputType.emailAddress,
                        decoration: InputDecoration(
                          labelText: context.tr('Correo electrónico', 'Email'),
                          prefixIcon: const Icon(Icons.mail_outline),
                          enabledBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide: const BorderSide(color: Mc.grisBorde),
                          ),
                          focusedBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide:
                                const BorderSide(color: Mc.naranja, width: 2),
                          ),
                        ),
                      ),
                      const SizedBox(height: 16),
                      TextField(
                        controller: _passwordController,
                        obscureText: _obscurePassword,
                        decoration: InputDecoration(
                          labelText: context.tr('Contraseña', 'Password'),
                          prefixIcon: const Icon(Icons.lock_outline),
                          suffixIcon: IconButton(
                            icon: Icon(
                              _obscurePassword
                                  ? Icons.visibility_off_outlined
                                  : Icons.visibility_outlined,
                            ),
                            onPressed: () {
                              setState(
                                  () => _obscurePassword = !_obscurePassword);
                            },
                          ),
                          enabledBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide: const BorderSide(color: Mc.grisBorde),
                          ),
                          focusedBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide:
                                const BorderSide(color: Mc.naranja, width: 2),
                          ),
                        ),
                      ),
                      const SizedBox(height: 24),
                      ElevatedButton(
                        onPressed: _isLoading ? null : _signIn,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Mc.naranja,
                          foregroundColor: Colors.white,
                          minimumSize: const Size.fromHeight(52),
                          elevation: 0,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(26),
                          ),
                        ),
                        child: const AppText(
                          'Entrar', "Sign in",
                          style: TextStyle(
                              fontSize: 16, fontWeight: FontWeight.w600),
                        ),
                      ),
                      const SizedBox(height: 24),
                      const Row(
                        children: [
                          Expanded(child: Divider()),
                          Padding(
                            padding: EdgeInsets.symmetric(horizontal: 12),
                            child: Text(
                              'o',
                              style: TextStyle(color: Mc.grisSuave),
                            ),
                          ),
                          Expanded(child: Divider()),
                        ],
                      ),
                      const SizedBox(height: 24),
                      OutlinedButton.icon(
                        onPressed: _isLoading ? null : _googleSignIn,
                        icon: SvgPicture.asset(
                          'assets/images/google_g.svg',
                          width: 20,
                          height: 20,
                        ),
                        label: const AppText(
                          'Continuar con Google', "Continue with Google",
                          style: TextStyle(
                            color: Color(0xFF3C4043),
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(52),
                          side: const BorderSide(color: Mc.grisBorde),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(26),
                          ),
                        ),
                      ),
                      const SizedBox(height: 16),
                      TextButton(
                        onPressed: _resetPassword,
                        child: const AppText(
                          '¿Olvidaste tu contraseña?', "Forgot your password?",
                          style: TextStyle(
                            color: Mc.naranja,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: _signUp,
                        child: const AppText(
                          'Regístrate', "Sign up",
                          style: TextStyle(
                            color: Mc.naranja,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      // Enlaces legales (obligatorios para Google Play / App Store).
                      Wrap(
                        alignment: WrapAlignment.center,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          TextButton(
                            onPressed: () => Enlaces.abrirWeb(
                                context, AppConfig.urlTerminos),
                            child: const AppText(
                              'Términos y Condiciones', "Terms and conditions",
                              style:
                                  TextStyle(color: Mc.grisSuave, fontSize: 12),
                            ),
                          ),
                          const Text('·',
                              style:
                                  TextStyle(color: Mc.grisSuave, fontSize: 12)),
                          TextButton(
                            onPressed: () => Enlaces.abrirWeb(
                                context, AppConfig.urlPrivacidad),
                            child: const AppText(
                              'Política de Privacidad', "Privacy policy",
                              style:
                                  TextStyle(color: Mc.grisSuave, fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          if (_ingresandoGoogle) _capaIngresando(),
        ],
      ),
    );
  }
}
