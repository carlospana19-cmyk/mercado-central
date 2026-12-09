/* Sentry — solo errores. Carga el loader oficial y fija los sample rates. */
/* Se carga como módulo ES porque AppConfig.js usa `export`. */
import { APP_CONFIG } from './AppConfig.js';

(function () {
  var key = (APP_CONFIG && APP_CONFIG.SENTRY_LOADER_KEY) || '';
  if (!key) { return; }

  function initSentry() {
    if (!window.Sentry) { return; }
    window.Sentry.init({
      environment: 'production',
      release: APP_CONFIG.VERSION || undefined,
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
  }

  var s = document.createElement('script');
  s.src = 'https://js.sentry-cdn.com/' + key + '.min.js';
  s.crossOrigin = 'anonymous';
  s.onload = function () {
    if (!window.Sentry) { return; }
    initSentry();
  };
  document.head.appendChild(s);
})();