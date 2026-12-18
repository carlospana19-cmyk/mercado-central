import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../features/search/models/category_catalog.dart';
import '../config/app_config.dart';

/// Excepción con mensaje listo para mostrar al usuario (equivalente a los
/// toasts de busqueda-visual.js en la web).
class BusquedaVisualException implements Exception {
  const BusquedaVisualException(this.mensaje);

  final String mensaje;
}

/// Resultado de la IA: texto de búsqueda (≤80) y categoría ya casada con
/// el catálogo maestro ('all' si la IA no devolvió una válida).
class ResultadoVisual {
  const ResultadoVisual({required this.textoBusqueda, required this.categoria, this.marca, this.modelo, this.tipo});

  final String? marca;
  final String? modelo;
  final String? tipo;

  final String textoBusqueda;
  final String categoria;
}

/// Búsqueda visual IA (paridad con busqueda-visual.js de la web):
///
/// - La foto se comprime ANTES en el lado del cliente (máx 1024 px, JPEG 0.8,
///   máx 5 MB) y viaja como data URL.
/// - Se llama a la Edge Function EN PRODUCCIÓN `busqueda-visual-v2` (la MISMA
///   que usa la web): NO se crean endpoints nuevos.
/// - El cupo lo aplica Supabase por cuenta, compartido con la web.
class BusquedaVisualService {
  BusquedaVisualService._();

  /// Máximo peso de la foto comprimida.
  static const int maxBytesFoto = 5 * 1024 * 1024; // 5 MB

  /// Timeout de la llamada a la Edge Function (spinner durante el proceso).
  static const Duration tiempoEspera = Duration(seconds: 20);

  /// Casar el nombre devuelto por la IA con el catálogo (sin acentos ni
  /// mayúsculas, como normalizar() de la web). Devuelve el nombre EXACTO
  /// del catálogo o 'all' si no hay coincidencia (sin filtro de categoría).
  static String categoriaDelCatalogo(String? devuelta) {
    if (devuelta == null) return 'all';
    final objetivo = _normalizar(devuelta);
    for (final c in fullCategoryCatalog) {
      if (_normalizar(c.name) == objetivo) return c.name;
    }
    return 'all';
  }

  /// POST a la Edge Function `busqueda-visual-v2` con el data URL de la foto
  /// y las categorías del catálogo. Lanza [BusquedaVisualException] con el
  /// mensaje del usuario cuando falla (red, 429/quota, timeout o servidor).
  static Future<ResultadoVisual> analizarFoto(String dataUrl) async {
    try {
      final auth = Supabase.instance.client.auth;
      var session = auth.currentSession;
      if (session?.isExpired == true) session = (await auth.refreshSession()).session;
      if (session == null) {
        throw const BusquedaVisualException('Inicia sesión para buscar por foto.');
      }
      final response = await http
          .post(
            Uri.parse('${AppConfig.supabaseUrl}/functions/v1/busqueda-visual-v2'),
            headers: {
              'Content-Type': 'application/json',
              'apikey': AppConfig.supabaseAnonKey,
              'Authorization': 'Bearer ${session.accessToken}',
            },
            body: jsonEncode({
              'imagen': dataUrl,
            }),
          )
          .timeout(tiempoEspera);

      Map<String, dynamic>? data;
      try {
        final decoded = jsonDecode(response.body);
        if (decoded is Map<String, dynamic>) data = decoded;
      } catch (_) {
        data = null; // cuerpo no JSON → mensaje genérico abajo
      }

      if (response.statusCode != 200 || data == null || data['ok'] != true) {
        throw BusquedaVisualException(
            _mensajeDeError(response.statusCode, data));
      }

      final texto = (data['texto_busqueda'] ?? data['tipo_producto'] ?? '').toString().trim();
      if (texto.isEmpty) {
        throw const BusquedaVisualException(
            'No se pudo analizar la foto. Intenta con otra.');
      }
      return ResultadoVisual(
        textoBusqueda: texto,
        categoria: categoriaDelCatalogo(data['categoria']?.toString()),
        marca: data['marca']?.toString(),
        modelo: data['modelo']?.toString(),
        tipo: data['tipo_producto']?.toString() ?? texto,
      );
    } on TimeoutException {
      throw const BusquedaVisualException(
          'La foto tardó demasiado en analizarse. Revisa tu conexión e intenta de nuevo.');
    } on SocketException {
      throw const BusquedaVisualException(
          'Sin conexión a internet. Revisa tu red e intenta de nuevo.');
    } on BusquedaVisualException {
      rethrow;
    } catch (_) {
      throw const BusquedaVisualException(
          'No se pudo analizar la foto. Intenta con otra.');
    }
  }

  /// Mapeo de errores igual que la web: 429 o cuota de la IA → servicio
  /// recargándose; el resto usa el error del servidor o uno genérico.
  static String _mensajeDeError(int statusCode, Map<String, dynamic>? data) {
    final error = (data?['error'] ?? '').toString();
    final texto = error.toLowerCase();
    if (statusCode == 429 ||
        texto.contains('quota') ||
        texto.contains('rate limit')) {
      return 'El servicio de IA se está recargando. Intenta en unos minutos.';
    }
    if (error.isNotEmpty) return error;
    return 'No se pudo analizar la foto. Intenta con otra.';
  }

  /// normalizar() de la web: minúsculas + quitar acentos (NFD).
  static String _normalizar(String txt) {
    const conAcentos = {
      'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a', 'ã': 'a',
      'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
      'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
      'ó': 'o', 'ò': 'o', 'ô': 'o', 'ö': 'o', 'õ': 'o',
      'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u',
      'ñ': 'n', 'ç': 'c',
    };
    var out = txt.trim().toLowerCase();
    conAcentos.forEach((de, a) => out = out.replaceAll(de, a));
    return out;
  }
}
