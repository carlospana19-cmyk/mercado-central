/* Sentry — loader oficial con sentryOnLoad + inicialización explícita. */
import { APP_CONFIG } from './AppConfig.js';

(function () {
  var key = (APP_CONFIG && APP_CONFIG.SENTRY_LOADER_KEY) || '';
  if (!key) { return; }

  // El loader llama a window.sentryOnLoad() antes de instalar Sentry.
  window.sentryOnLoad = function () {
    if (!window.Sentry) { return; }
    window.Sentry.init({
      environment: 'production',
      release: (APP_CONFIG && APP_CONFIG.VERSION) || undefined,
      sampleRate: 1.0,
      tracesSampleRate: 0.1,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      ignoreErrors: [
        'ResizeObserver loop',
        'Non-Error promise rejection',
        'Load failed',
        'NetworkError',
        'Failed to fetch'
      ],
      beforeSend: function (event) {
        var vals = (event.exception && event.exception.values) || [];
        for (var i = 0; i < vals.length; i++) {
          var st = vals[i].stacktrace;
          if (st && st.frames) {
            for (var j = 0; j < st.frames.length; j++) {
              var f = st.frames[j].filename || '';
              if (f.indexOf('chrome-extension://') === 0 || f.indexOf('moz-extension://') === 0) {
                return null;
              }
            }
          }
        }
        return event;
      }
    });
    console.log('[Sentry] inicializado');
  };

  // Carga el loader con una etiqueta REAL en el DOM (no createElement),
  // para que el loader encuentre su propio <script> y arranque.
  var s = document.createElement('script');
  s.src = 'https://js.sentry-cdn.com/' + key + '.min.js';
  s.crossOrigin = 'anonymous';
  s.setAttribute('data-sentry-loader', 'true');
  // Escribir la etiqueta dentro del DOM en vez de solo asignar src:
  document.head.appendChild(s);

  // Respaldo: si en 5 s no hay Sentry, avisar en consola.
  setTimeout(function () {
    if (!window.Sentry) {
      console.warn('[Sentry] el SDK no se cargó. Revisar CSP o el loader key.');
    } else if (!window.Sentry.getClient || !window.Sentry.getClient()) {
      window.Sentry.init && window.sentryOnLoad();
    }
  }, 5000);
})();