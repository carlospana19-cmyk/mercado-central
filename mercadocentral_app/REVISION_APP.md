# Revision de la app Flutter

## 1. Ubicacion y estado Git

- Ruta: `mercadocentral_app/` dentro del repositorio web `carlospana19-cmyk/mercado-central`.
- La app no tiene repositorio Git propio; comparte el repositorio con la web.
- Rama actual: `main`.
- Remoto `origin`: GitHub, sin credenciales incluidas en este informe.
- Estado local al revisar: solo `lib/core/utils/route_observer.dart` aparece como archivo nuevo sin seguimiento. No se modificaron ni incluyeron cambios de la web.

## 2. Flutter, Dart y estructura

- Versiones declaradas: Flutter `>=3.16.0`; SDK Dart `^3.1.5`.
- Version local: Flutter 3.35.3, canal stable; Dart 3.9.2.
- Version visible de la app: `1.0.0+1`.
- Carpetas principales:
  - `lib/main.dart`: punto de entrada y rutas.
  - `lib/core/`: configuracion, servicios y utilidades.
  - `lib/features/`: anuncios, autenticacion, categorias, chat, favoritos, perfil, busqueda y publicacion.
  - `assets/`: iconos, splash, logo, portada y categorias.
  - `android/`, `ios/`, `web/`, `macos/`, `linux/` y `windows/`: proyectos de plataforma.
  - `test/`: prueba widget existente.
  - `tool/`: utilidad de verificacion de esquema.

## 3. Plataformas

Configuradas:

- Android.
- iOS.
- Web.
- macOS.
- Linux.
- Windows.

Configuradas significa que existen proyectos/archivos de plataforma. No se realizaron pruebas reales en navegador, emulador ni dispositivo en esta revision.

## 4. Dependencias principales

Dependencias principales declaradas en `pubspec.yaml`:

- Supabase: `supabase_flutter`.
- Multimedia y archivos: `image_picker`, `cached_network_image`, `flutter_svg`.
- Mapas y ubicacion: `google_maps_flutter`, `geocoding`.
- Navegacion externa y compartir: `url_launcher`, `share_plus`.
- IA/HTTP: `http`.
- WebView: `webview_flutter` y `webview_flutter_android`.
- Persistencia local: `shared_preferences`.
- Internacionalizacion: `intl`.
- Iconos: `font_awesome_flutter`, `cupertino_icons`.
- Herramientas de desarrollo: `flutter_lints`, `flutter_native_splash`, `flutter_launcher_icons`.

Existe `pubspec.lock` y esta conservado en el proyecto.

## 5. Punto de entrada, navegacion y estado

- `lib/main.dart` inicializa formato local, Supabase y la sesion antes de ejecutar la app.
- Navegacion basada en rutas nombradas de `MaterialApp`:
  - `/`: `LoginPage`.
  - `/home`: `HomePage`.
  - `/upload`: `UploadPage`.
- El listener global de Supabase reemplaza rutas al detectar `signedIn` o `signedOut`.
- Gestion de estado principal mediante `StatefulWidget` y `setState`; no hay Provider, Riverpod, Bloc ni GetX identificado como solucion global.

## 6. Pantallas y estado funcional

Pantallas y modulos encontrados:

- Inicio y busqueda.
- Registro, login, recuperacion y verificacion OTP.
- Publicacion de anuncios con pasos de plan, detalles y fotos.
- Detalle de anuncio.
- Favoritos.
- Perfil y edicion de perfil.
- Mis anuncios y edicion de anuncios.
- Reseñas y dialogo de reportes.
- Conversaciones y chat.
- Categorias y resultados de busqueda.

Estado basado en implementacion de codigo, no probado en dispositivo:

- Login, registro, OTP, recuperacion y Google OAuth: implementados en codigo.
- Publicacion, fotos y edicion: implementados con servicios de Supabase.
- Chat, favoritos, perfil, busqueda y detalle: implementados en codigo.
- Pagos para planes basicos/premium/destacado: no habilitados; la pantalla muestra validacion de token y el codigo indica que el pago aun no esta disponible.
- Otros flujos: no verificados de punta a punta.

## 7. Configuracion de Supabase

- Cliente configurado en `lib/core/config/app_config.dart`.
- Inicializacion en `lib/main.dart` con URL y clave publishable/anon.
- Comparacion con la web: `supabase-client.js` usa el mismo identificador de proyecto y la misma clave publica de cliente.
- El proyecto comparte backend con la web segun los archivos revisados.
- No hay que copiar valores de claves secretas al compartir el codigo o este informe.
- La clave encontrada es una clave publishable de cliente; no se identifico `service_role` ni clave secreta versionada.

## 8. Estado de servicios

- Registro: implementado con Supabase Auth y confirmacion opcional por OTP.
- Login con correo/contraseña: implementado.
- Login con Google: implementado mediante OAuth y deep link.
- Recuperacion de contraseña: implementada.
- Anuncios: consulta, creacion y edicion implementadas.
- Fotos: seleccion y subida implementadas.
- Mensajeria: conversaciones y mensajes consultados desde Supabase.
- Notificaciones push: no se encontro configuracion de Firebase/FCM ni dependencia correspondiente; no verificado.
- Banners promocionales: existe widget de banners/heroe alimentado por el servicio correspondiente; su contenido y visibilidad deben verificarse contra Supabase.
- Sentry: no se encontro configuracion ni dependencia.

## 9. Identificadores y plataforma

- Android namespace: `com.example.mercadocentral_app`.
- Android `applicationId`: `com.mercadoscentral.app`.
- iOS bundle principal: `com.mercadoscentral.app`.
- Tests iOS: `com.mercadoscentral.app.RunnerTests`.
- Deep link registrado: `mercadoscentral://login-callback` en Android e iOS.
- Android tiene permisos de Internet y consultas para HTTPS, WhatsApp, correo y telefono.
- No se incluyo ni publico configuracion de firma. Archivos locales presentes pero ignorados:
  - `android/key.properties`.
  - `android/app/upload-keystore.jks`.
  - `android/local.properties` para la clave de Google Maps.
- Google Maps usa `MAPS_API_KEY` desde `android/local.properties`; no hay clave incluida en el proyecto versionado.

## 10. Ejecucion

Instalar dependencias:

```powershell
cd mercadocentral_app
flutter pub get
```

Ejecutar en web:

```powershell
flutter run -d chrome
```

Ejecutar en emulador Android:

```powershell
flutter emulators
flutter emulators --launch <emulador>
flutter run -d <device-id>
```

Requisitos:

- Tener configuracion local de Supabase en el codigo o mediante una ruta establecida para el entorno.
- Para Android release se necesita `android/key.properties` y el keystore correspondiente.
- Para Google Maps se necesita `MAPS_API_KEY` en `android/local.properties`.
- OAuth Google requiere que el proveedor y el deep link esten configurados en Supabase y en las plataformas.

## 11. Analisis y pruebas

- `flutter analyze` fue iniciado, pero no termino dentro de 8 minutos y fue detenido.
- `flutter analyze lib test` fue iniciado, pero no termino dentro de 5 minutos y fue detenido.
- `flutter test test/widget_test.dart` se ejecuto y fallo:
  - La prueba intenta construir `MercadoCentralApp` sin inicializar Supabase.
  - `Supabase.instance` lanza una excepcion por falta de inicializacion.
  - La prueba no encuentra `MaterialApp` como consecuencia.
- No se realizaron pruebas en navegador ni emulador.
- No se modificaron funcionalidades durante esta revision.

## 12. Sentry

No se identifico integracion de Sentry en dependencias, configuracion ni codigo. No se instalo ni configuro.
