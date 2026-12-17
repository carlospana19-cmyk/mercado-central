import Head from 'next/head'
import shell from '../publish-shell.json'

export default function Publish() {
  return <>
    <Head>
      <title>Publicar anuncio | Mercados Central</title>
      <meta name="robots" content="noindex, nofollow, noarchive"/>
    </Head>
    <div style={{display:'contents'}} dangerouslySetInnerHTML={{__html:shell}}/>
    <noscript>Activa JavaScript para publicar un anuncio.</noscript>
  </>
}
