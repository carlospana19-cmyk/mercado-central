import Head from 'next/head'
export default function Favorites() {
  return <>
    <Head>
      <title>Favoritos | Mercados Central</title>
      <meta name="robots" content="noindex, nofollow, noarchive"/>
    </Head>
    <div id="navbar-container"/>
    <main className="results-page">
      <div className="results-page-head">
        <h1>Mis favoritos</h1>
        <p id="favorites-status" role="status">Cargando favoritos…</p>
        <p><a href="resultados.html">Explorar anuncios</a></p>
      </div>
      <div id="results-container" className="box-container results-grid"/>
      <button type="button" id="favorites-more" className="btn-cargar-mas" hidden>Cargar más</button>
      <noscript>Activa JavaScript para consultar tus favoritos.</noscript>
    </main>
    <div id="footer-container"/>
  </>
}
