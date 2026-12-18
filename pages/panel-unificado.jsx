import Head from 'next/head'
import shell from '../panel-shell.json'

export default function Panel() {
  return <>
    <Head>
      <title>Mi panel | Mercados Central</title>
      <meta name="robots" content="noindex, nofollow, noarchive"/>
    </Head>
    <p id="panel-loading" role="status">Cargando tu cuenta…</p>
    <div style={{display:'contents'}} dangerouslySetInnerHTML={{__html:shell}}/>
    <noscript>Activa JavaScript para acceder a tu cuenta.</noscript>
  </>
}
