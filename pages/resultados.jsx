import Head from 'next/head'
import { COLUMNAS_TARJETA, esc } from '../utilidades-ui'
import { tarjetaAnuncioHTML } from '../tarjeta-anuncio'
import { RESULTS_PER_PAGE, orderResults } from '../results-order'
import template from '../results-shell.json'

export async function getServerSideProps({req,res}) {
  res.setHeader('Cache-Control','private, no-store')
  const params = new URL(req.url,'https://localhost').searchParams
  const category = params.get('category') || 'all'
  const term = (params.get('q') || '').toLowerCase()
  const location = (params.get('location') || '').toLowerCase()
  const fallback = {props:{html:template}}
  // Las búsquedas visuales conservan su paginación y sesión en el navegador.
  if (params.get('visual') === '1') return fallback
  try {
    const url = new URL('/rest/v1/anuncios', process.env.MC_PUBLIC_URL)
    const filters = new URLSearchParams({
      select:COLUMNAS_TARJETA+',imagenes(url_imagen)',
      activo:'eq.true',order:'fecha_publicacion.desc',limit:'200'
    })
    if (category !== 'all') filters.set('categoria','eq.'+category)
    if (location) filters.set('ubicacion','ilike.%'+location+'%')
    if (term) {
      const value = JSON.stringify('%'+term+'%')
      filters.set('or','('+['titulo','descripcion','categoria','provincia','distrito']
        .map(field=>field+'.ilike.'+value).join(',')+')')
    }
    url.search = filters
    const r = await fetch(url,{headers:{apikey:process.env.MC_PUBLIC_KEY},signal:AbortSignal.timeout(2500)})
    if (!r.ok) return fallback
    const ads = orderResults(await r.json())
    const cards = ads.slice(0,RESULTS_PER_PAGE).map(ad=>tarjetaAnuncioHTML(ad)).join('')
    const summary = 'Encontrados <strong>'+ads.length+'</strong> anuncios'+
      (category==='all'?'':' en <strong>'+esc(category)+'</strong>')
    const html = template.replace('id="results-container"',()=> 'id="results-container" data-ssr-count="'+ads.length+'"')
      .replace('<!-- Los resultados se insertan aquí con JavaScript -->',()=>cards)
      .replace('<p>Cargando resultados…</p>',()=>summary)
    return {props:{html}}
  } catch {return fallback}
}

export default function Results({html}) {
  return <><Head><title>Resultados | Mercados Central</title>
    <meta name="robots" content="noindex, nofollow, noarchive"/></Head>
    <div style={{display:'contents'}} dangerouslySetInnerHTML={{__html:html}}/></>
}
