import Head from 'next/head'
import shell from '../edit-shell.json'

export default function EditAd() {
  return <>
    <Head>
      <title>Editar anuncio | Mercados Central</title>
      <meta name="robots" content="noindex, nofollow, noarchive"/>
    </Head>
    <p id="edit-loading" role="status">Cargando anuncio…</p>
    <div style={{display:'contents'}} dangerouslySetInnerHTML={{__html:shell}}/>
    <noscript>Activa JavaScript para editar un anuncio.</noscript>
  </>
}
