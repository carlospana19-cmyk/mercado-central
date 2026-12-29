import {renderHome} from '../home-render'
import Head from 'next/head'
import {COLUMNAS_TARJETA} from '../utilidades-ui'

export async function getServerSideProps({res}) {
  const start = Date.now()
  res.setHeader('Cache-Control','private, no-store')
  const key = process.env.MC_PUBLIC_KEY
  const origin = process.env.MC_PUBLIC_URL
  const signal = AbortSignal.timeout(2400)
  async function list(featured) {
    const url = new URL('/rest/v1/anuncios',origin)
    url.search = new URLSearchParams({
      select:COLUMNAS_TARJETA+',imagenes(url_imagen),profiles(id,nombre_negocio,url_foto_perfil,nombre_completo)',
      activo:'eq.true', or:'(is_sold.is.null,is_sold.eq.false)', order:'created_at.desc,id.asc', limit:featured?'100':'12',
      ...(featured ? {featured_plan:'in.(destacado,top)',featured_until:'gt.'+new Date().toISOString()} : {})
    })
    const response = await fetch(url,{headers:{apikey:key},signal})
    if(!response.ok) throw Error('Consulta pública fallida')
    return response.json()
  }
  let ads = null
  try {
    ads = await list(true)
    if(!ads.length) ads = await list(false)
  } catch(e) { console.warn('Respaldo en navegador',e.name) }
  res.setHeader('Server-Timing','portada;dur='+(Date.now()-start))
  return {props:{markup:ads === null ? null : renderHome(ads)}}
}

export default function Home({markup}) {
  return <>
    <Head><title>Mercados Central — Anuncios clasificados en Panamá</title>
      <meta name="robots" content="noindex, nofollow, noarchive"/></Head>
    <section className="products" id="products">
      <div className="box-container" data-ssr={markup === null ? undefined : 'home'}
        dangerouslySetInnerHTML={{__html:markup || ''}}/>
    </section>
  </>
}
