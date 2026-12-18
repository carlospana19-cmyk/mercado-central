import editShell from '../edit-shell.json'
import {authMode} from '../auth-routes'
import NextDocument, {Html, Head, Main, NextScript} from 'next/document'

// Fragmentos estáticos de la portada original, sin datos de usuarios.
function SentryScripts() {
  return <>
      <script src="https://browser.sentry-cdn.com/11.25.0/bundle.min.js" crossOrigin="anonymous" defer />
      <script src="/sentry-client.js" defer />
  </>
}

export default class Document extends NextDocument {
 render() {
  const auth = authMode(this.props.__NEXT_DATA__.page)
  if (this.props.__NEXT_DATA__.page === '/admin') {
    return <Html lang="es"><Head>
      <meta httpEquiv="Content-Security-Policy" content="connect-src * https://*.ingest.us.sentry.io https://*.ingest.sentry.io; default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://browser.sentry-cdn.com https://fonts.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; frame-src 'self' https://wa.me; child-src 'self' https://wa.me;" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" />
    <SentryScripts />
    </Head><body>
      <Main/>
      <NextScript/>
      <script type="module" src="/admin-logic.js" />
    </body></Html>
  }
  const publish = this.props.__NEXT_DATA__.page === '/publicar'
  const edit = this.props.__NEXT_DATA__.page === '/editar-anuncio'
  const panel = this.props.__NEXT_DATA__.page === '/panel-unificado'
  const favorites = this.props.__NEXT_DATA__.page === '/favoritos'
  const seller = this.props.__NEXT_DATA__.page === '/perfil-vendedor'
  const detail = this.props.__NEXT_DATA__.page === '/detalle-producto'
  const results = this.props.__NEXT_DATA__.page === '/resultados'
  return <Html lang="es"><Head>
    {publish ? <meta httpEquiv="Content-Security-Policy" content="connect-src * http://127.0.0.1:5000 https://*.ingest.us.sentry.io https://*.ingest.sentry.io; default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://browser.sentry-cdn.com https://fonts.googleapis.com https://maps.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; frame-src 'self' https://wa.me https://www.google.com https://maps.google.com; child-src 'self' https://wa.me https://www.google.com https://maps.google.com; script-src-elem 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://browser.sentry-cdn.com https://maps.googleapis.com;" /> : edit ? <meta httpEquiv="Content-Security-Policy" content="connect-src * https://*.ingest.us.sentry.io https://*.ingest.sentry.io; default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://browser.sentry-cdn.com https://fonts.googleapis.com https://maps.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; frame-src 'self' https://wa.me; child-src 'self' https://wa.me;" /> : panel ? <meta httpEquiv="Content-Security-Policy" content="connect-src * https://*.ingest.us.sentry.io https://*.ingest.sentry.io; default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://browser.sentry-cdn.com https://fonts.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; frame-src 'self' https://wa.me; child-src 'self' https://wa.me;" /> : detail ? <meta httpEquiv="Content-Security-Policy" content="connect-src * https://*.ingest.us.sentry.io https://*.ingest.sentry.io; default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://browser.sentry-cdn.com https://fonts.googleapis.com https://maps.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; img-src 'self' data: https: https://maps.gstatic.com https://*.googleapis.com https://*.ggpht.com; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; frame-src 'self' https://wa.me https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com; child-src 'self' https://wa.me https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com;" /> : <>
    <meta httpEquiv="Content-Security-Policy" content="connect-src * https://*.ingest.us.sentry.io https://*.ingest.sentry.io; default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://browser.sentry-cdn.com https://fonts.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; img-src 'self' data: blob: https:; media-src 'self' https:; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; frame-src 'self' https://wa.me https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com; child-src 'self' https://wa.me https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com;" />
    {!publish && !edit && !panel && !auth && !favorites && !seller && <link rel="canonical" href={results ? "https://www.mercadoscentral.com/resultados.html" : "https://www.mercadoscentral.com/"} />}
    </>}
<link rel="icon" type="image/png" href="favicon-96x96.png" />
<link rel="icon" type="image/svg+xml" href="favicon.svg" />
<link rel="shortcut icon" href="favicon.ico" />
<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@600;700;800&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="css/all.min.css" />
<link rel="stylesheet" href="mc-categorias.css?v=5" />
<link rel="stylesheet" href={publish ? "https://cdn.jsdelivr.net/npm/swiper@10/swiper-bundle.min.css" : "https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.css"} />
<link rel="stylesheet" href="mc-base.css?v=30" />
{detail && <link rel="stylesheet" href="mc-detail.css?v=12" />}
<link rel="stylesheet" href={publish || edit ? "mc-publish.css?v=15" : panel ? "panel-unificado.css?v=2" : auth ? "mc-auth.css?v=4" : favorites || seller || detail || results ? "mc-results.css?v=8" : "mc-home.css?v=34"} />
<link rel="stylesheet" href="mc-tarjeta-2026.css?v=4" />
    {panel && <link rel="stylesheet" href="mc-messages.css?v=3" />}
    {seller && <link rel="stylesheet" href="mc-perfil.css?v=1" />}
    <SentryScripts />
    <script src="/i18n.js?v=1" defer />
  </Head><body id={panel ? 'panel-unificado-page' : auth ? (auth === 'registro' ? 'pagina-registro' : 'pagina-login') : publish || edit || favorites || seller || detail || results ? undefined : "index-page"}>
    {!publish && !edit && !panel && !auth && !favorites && !seller && !detail && !results && <div style={{display:'contents'}} dangerouslySetInnerHTML={{__html:"\n\n    <!-- NAVBAR (componente dinámico — sin cambios) -->\n    <div id=\"navbar-container\"></div>\n\n    <!-- HERO (FASE 1-E: carrusel de 2 láminas con crossfade, paridad con la APK.\n         El carrusel aplica SOLO en el estado \"sin avisos activos\": si hero-ads.js\n         trae publicidad, los avisos reemplazan ambas láminas vía #hero-slides) -->\n    <section class=\"hero-search hero-full\">\n        <div class=\"hero-fondo-carrusel\">\n            <img class=\"hero-fondo is-activa\" src=\"mercadocentral_app/assets/images/hero-portada.jpg\" alt=\"Casa moderna en venta, portada de Mercados Central\">\n            <img class=\"hero-fondo\" src=\"mercadocentral_app/assets/images/hero-tarjetas.jpg\" alt=\"Anuncios clasificados cerca de ti, Mercados Central\">\n        </div>\n        <!-- PUBLICIDAD DEL HERO (hero-ads.js): oculto hasta que haya avisos activos -->\n        <div class=\"hero-carousel\">\n            <div class=\"hero-swiper swiper\">\n                <div class=\"swiper-wrapper\" id=\"hero-slides\"></div>\n                <div class=\"swiper-pagination\"></div>\n            </div>\n        </div>\n        <div class=\"hero-content\">\n            <div class=\"hero-text-content\">\n                <h1 class=\"hero-title-animated\" id=\"hero-titulo\">La plataforma que reúne <span class=\"highlight-text\">muchos mercados</span></h1>\n                <p class=\"hero-subtitle\">El punto de encuentro para hacer buenos negocios. Publica gratis o explora anuncios en bienes raíces, vehículos, tecnología y más.</p>\n                <div class=\"hero-acciones\">\n                    <a href=\"#products\" class=\"btn-hero-explorar\">Explorar anuncios</a>\n                    <a href=\"publicar.html\" class=\"btn-hero-publicar\">Publicar gratis</a>\n                </div>\n            </div>\n        </div>\n    </section>\n\n    <!-- CATEGORÍAS (FASE 2: grid de iconos con categorías reales, las llena categorias-home.js) -->\n    <section class=\"categories-section\">\n        <div id=\"categorias-grid\" class=\"categorias-grid\" aria-label=\"Categorías del sitio\"></div>\n    </section>\n\n\n    <!-- ANUNCIOS -->\n    "}}/>}
    <Main/>
    {edit && <>
      <p id="edit-loading" role="status">Cargando anuncio…</p>
      <div style={{display:'contents'}} dangerouslySetInnerHTML={{__html:editShell}}/>
      <noscript>Activa JavaScript para editar un anuncio.</noscript>
    </>}
    {!publish && !edit && !panel && !auth && !favorites && !seller && !detail && !results && <div style={{display:'contents'}} dangerouslySetInnerHTML={{__html:"\n\n    <!-- BANDA DE CONFIANZA (nueva) -->\n    <section class=\"trust-band\">\n        <div class=\"trust-row\">\n            <div class=\"trust-item\">\n                <i class=\"fas fa-shield-alt\"></i>\n                <div><strong>Negocios seguros</strong><span>Consejos para operar con confianza.</span></div>\n            </div>\n            <div class=\"trust-item\">\n                <i class=\"fas fa-check-circle\"></i>\n                <div><strong>Vendedores reales</strong><span>Perfiles con historial y reseñas.</span></div>\n            </div>\n            <div class=\"trust-item\">\n                <i class=\"fas fa-bolt\"></i>\n                <div><strong>Publica en 2 minutos</strong><span>Gratis, desde el celular.</span></div>\n            </div>\n        </div>\n    </section>\n\n    <!-- CTA VENDEDORES (nueva) -->\n    <section class=\"seller-cta\">\n        <div class=\"seller-cta-in\">\n            <div>\n                <h2>¿Tienes algo que vender?</h2>\n                <p>Publica tu anuncio gratis hoy y llega a miles de compradores en tu ciudad.</p>\n            </div>\n            <a href=\"publicar.html\" class=\"btn btn-primary\"><i class=\"fas fa-plus\"></i> Publicar ahora</a>\n        </div>\n    </section>\n\n    <!-- FOOTER (componente dinámico — sin cambios) -->\n    <div id=\"footer-container\"></div>\n\n    <!-- Scripts (mismos, mismo orden) -->\n    \n    \n    \n    \n\n    <!-- SVG defs para badges metálicos (los usa main.js — no borrar) -->\n    <svg style=\"display:none\">\n        <defs>\n            <radialGradient id=\"shine\" cx=\"50%\" cy=\"35%\" r=\"75%\">\n                <stop offset=\"0%\" stop-color=\"rgba(255,255,255,0.35)\"/>\n                <stop offset=\"60%\" stop-color=\"rgba(255,255,255,0.08)\"/>\n                <stop offset=\"100%\" stop-color=\"rgba(0,0,0,0)\"/>\n            </radialGradient>\n            <linearGradient id=\"rimGloss\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\">\n                <stop offset=\"0%\" stop-color=\"rgba(255,255,255,0.7)\"/>\n                <stop offset=\"50%\" stop-color=\"rgba(255,255,255,0.2)\"/>\n                <stop offset=\"100%\" stop-color=\"rgba(0,0,0,0.1)\"/>\n            </linearGradient>\n            <path id=\"star\" d=\"M0,-8 L2.4,-2.6 L8,-2.6 L3.2,0.9 L5.0,6.4 L0,3.2 L-5.0,6.4 L-3.2,0.9 L-8,-2.6 L-2.4,-2.6 Z\"/>\n        </defs>\n    </svg>\n\n    \n    \n    \n"}}/>}
    <NextScript/>
    <script src={publish ? "https://cdn.jsdelivr.net/npm/swiper@10/swiper-bundle.min.js" : "https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.js"} defer />
    {edit && <script src={"https://maps.googleapis.com/maps/api/js?key=AIzaSyBijfhc6uDfEfzAreBjH_tJpYpc1yDvFas&libraries=places"} defer />}
    {panel ? <>
      <script type="module" src="/panel-unificado-logic.js" />
    </> : <script type="module" src="main.js" defer />}
    {publish && <>
      <script type="module" src="/publish-logic.js" />
      <script type="module" src="/form-logic.js" />
      <script src="/ia-button.js" defer />
    </>}
    {favorites && <script type="module" src="/favoritos-logic.js" />}
    {seller && <script type="module" src="perfil-vendedor-logic.js" />}
    {detail && <script type="module" src="product-detail-logic.js" />}
    {results && <script type="module" src="results-logic.js" />}
    <script type="module" src="navbar-logic.js" />
    <script src="load-components.js" defer />
    <script type="module" src="search-global.js" />
    {!publish && !edit && !panel && !auth && !favorites && !seller && !detail && !results && <script type="module" src="categorias-home.js" />}
    {!publish && !edit && !panel && !auth && !favorites && !seller && !detail && !results && <script type="module" src="busqueda-visual.js" />}
  </body></Html>
}
}
