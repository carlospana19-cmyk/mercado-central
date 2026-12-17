// Compartido por las páginas Next. No bloquear la web si el SDK no carga.
if (window.Sentry?.init && !window.Sentry.getClient?.() && !window.__mcSentryStarted) {
    window.Sentry.init({
        dsn: 'https://a8c7a85a5b23ad919a46a8b8018c03f8@o4512572287090688.ingest.us.sentry.io/4512572345090048',
        environment: 'production',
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
        ]
    });
    window.__mcSentryStarted = true;
}
