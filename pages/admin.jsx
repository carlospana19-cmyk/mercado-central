import Head from 'next/head'
import shell from '../admin-shell.json'

export default function Admin() {
  return <>
    <Head>
      <title>Administración | Mercados Central</title>
      <meta name="robots" content="noindex, nofollow, noarchive"/>
      <style>{shell.css}</style>
    </Head>
    <p role="status" id="admin-status">Verificando acceso…</p>
    <div id="admin-content" hidden inert dangerouslySetInnerHTML={{__html:shell.html}}/>
    <noscript>Activa JavaScript para acceder a Administración.</noscript>
  </>
}
