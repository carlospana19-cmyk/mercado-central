import Head from 'next/head'
import {COLUMNAS_TARJETA, precioTexto, urlDetalle} from '../utilidades-ui'

export async function getServerSideProps({res}) {
  const start = Date.now()
  res.setHeader('Cache-Control','private, no-store')
  const fs = await import('node:fs')
  const config = fs.readFileSync(process.cwd()+'/supabase-client.js','utf8')
  const key = config.match(/const supabaseAnonKey\s*=\s*['"](sb_publishable_[\w-]+)['"]/)?.[1]
  const origin = config.match(/const supabaseUrl\s*=\s*['"](https:\/\/[a-z0-9]+\.supabase\.co)/)?.[1]
  const signal = AbortSignal.timeout(2400)
  async function list(featured) {
    const url = new URL('/rest/v1/anuncios',origin)
    url.search = new URLSearchParams({
      select:COLUMNAS_TARJETA+',imagenes(url_imagen),profiles(id,nombre_negocio,url_foto_perfil,nombre_completo)',
      activo:'eq.true', order:'created_at.desc', limit:featured?'100':'12',
      ...(featured ? {featured_plan:'eq.destacado',featured_until:'gt.'+new Date().toISOString()} : {})
    })
    const response = await fetch(url,{headers:{apikey:key},signal})
    if(!response.ok) throw Error('Consulta pública fallida')
    return response.json()
  }
  let ads = []
  try {
    ads = await list(true)
    if(!ads.length) ads = await list(false)
  } catch(e) { console.warn('Respaldo en navegador',e.name) }
  res.setHeader('Server-Timing','portada;dur='+(Date.now()-start))
  return {props:{ads}}
}

function Card({ad,hero=false}) {
  const image = [ad.url_portada,ad.imagenes?.[0]?.url_imagen,ad.url_galeria?.[0]]
    .find(src=>typeof src==='string' && /^https:\/\//i.test(src))
  const price = ad.is_sold?'Vendido':precioTexto(ad)||'A consultar'
  const place = [ad.distrito,ad.provincia].filter(Boolean).join(', ')
  const href = ad.is_sold?undefined:urlDetalle(ad.id)
  const picture = image && <img src={image} alt="" loading="lazy"/>
  if(hero) return <div className="elite-banner-container">
    <div className="elite-banner-label"><span className="elite-label-text">Recién Agregado</span></div>
    <div className="elite-slider-wrapper"><div className="elite-banner-slide active">
      <a className="elite-banner" href={href}><div className="elite-banner-image">{picture}</div>
      <div className="elite-banner-content"><div className="elite-banner-price">{price}</div>
      <h3 className="elite-banner-title">{ad.titulo}</h3><div className="elite-banner-location">{place}</div></div></a>
    </div></div></div>
  return <a className="mc-card card" href={href}>
    <div className="mc-card-foto">{picture}</div><div className="mc-card-cuerpo">
    <div className="mc-card-precio"><span className="mc-precio-valor">{price}</span></div>
    <h3 className="mc-card-titulo">{ad.titulo}</h3><p className="mc-card-meta">{place}</p></div></a>
}

export default function Home({ads}) {
  return <>
    <Head><title>Mercados Central — Anuncios clasificados en Panamá</title>
      <meta name="robots" content="noindex, nofollow, noarchive"/></Head>
    <section className="products" id="products"><div className="box-container">
      {ads.length>0 && <div className="main-content-wrapper">
        <Card hero ad={ads[0]}/>
        {ads.length>5 && <div className="ads-row row-3-cols">
          {ads.slice(5,11).map(ad=><Card key={ad.id} ad={ad}/>)}
        </div>}
      </div>}
    </div></section>
  </>
}
