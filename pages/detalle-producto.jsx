import Head from 'next/head'
import {esc,rebajaHTML} from '../utilidades-ui'
import {COLUMNAS_DETALLE, publicGallery, galleryMarkup} from '../detail-public'
import shell from '../detail-shell.json'

const base = 'https://www.mercadoscentral.com'
const route = base + '/detalle-producto.html'

export async function getServerSideProps({req,res}) {
  res.setHeader('Cache-Control','private, no-store')
  const id = new URL(req.url,base).searchParams.get('id')
  function missing() {
    res.statusCode = 404
    return {props:{unavailable:true}}
  }
  if (!id || !/^[1-9]\d{0,17}$/.test(id)) return missing()
  try {
    const url = new URL('/rest/v1/anuncios',process.env.MC_PUBLIC_URL)
    url.search = new URLSearchParams({
      select:COLUMNAS_DETALLE+',profiles(nombre_negocio,nombre_completo,url_foto_perfil)',
      id:'eq.'+id,activo:'eq.true',limit:'1'
    })
    const response = await fetch(url,{headers:{apikey:process.env.MC_PUBLIC_KEY},signal:AbortSignal.timeout(2500)})
    if (!response.ok) throw Error('Consulta pública no disponible')
    const [ad] = await response.json()
    if (!ad) return missing()
    const photos = publicGallery(ad,process.env.MC_PUBLIC_URL)
    return {props:{ad,images:photos.length?photos:['img/placeholder.jpg']}}
  } catch {
    // Una falla transitoria no implica que el anuncio haya sido retirado.
    return {props:{}}
  }
}

function initialHTML(ad,images) {
  if (!ad) return shell
  const seller = Array.isArray(ad.profiles) ? ad.profiles[0] : ad.profiles
  const name = seller?.nombre_negocio || seller?.nombre_completo
  const price = new Intl.NumberFormat('es-PA',{style:'currency',currency:'PAB'}).format(ad.precio||0)
  const fields = {
    'product-name':esc(ad.titulo || 'Sin título'),
    'product-description':esc(ad.descripcion || 'Sin descripción'),
    'product-price':esc(price),
    'product-visits':esc(ad.visitas||0),
    'product-date': ad.fecha_publicacion ? esc(new Date(ad.fecha_publicacion).toLocaleDateString('es-PA',{timeZone:'America/Panama'})) : '',
    'gallery-wrapper':galleryMarkup(ad,images),
    'seller-line':name ? '<a class="seller-link" href="perfil-vendedor.html?id='+encodeURIComponent(ad.user_id)+'">'+esc(name)+'</a>' : ''
  }
  const discount = rebajaHTML(ad)
  return shell.replace(/(id="([\w-]+)">)[^<]*/g,(full,start,id)=>
    Object.hasOwn(fields,id) ? start+fields[id] : full)
    .replace(/(<div class="price" id="product-price">[^<]*<\/div>)/, (_, element) =>
      element + (discount ? '<div class="detail-price-drop">'+discount+'</div>' : ''))
}

export default function Detail({ad,images,unavailable}) {
  const title = (unavailable ? 'Anuncio no disponible' : ad?.titulo || 'Anuncio')+' | Mercados Central'
  const url = ad ? route+'?id='+ad.id : route
  const price = Number(ad?.precio)>0 ? 'B/. '+Number(ad.precio).toFixed(2)+' · ' : ''
  const description = price+String(ad?.descripcion || 'Mercados Central Panamá').replace(/\s+/g,' ').slice(0,155)
  const image = /^https?:\/\//i.test(images?.[0]||'') ? images[0] : base+'/logo-mercado-central.png'
  return <>
    <Head>
      <title>{title}</title>
      <link id="mc-canonical" rel="canonical" href={url}/>
      <meta name="robots" content="noindex, nofollow, noarchive"/>
      <meta name="description" content={description}/>
      <meta property="og:type" content="website"/>
      <meta property="og:site_name" content="Mercados Central"/>
      <meta property="og:url" content={url}/>
      <meta property="og:title" content={title}/>
      <meta property="og:description" content={description}/>
      <meta property="og:image" content={image}/>
      <meta name="twitter:card" content="summary_large_image"/>
      <meta name="twitter:title" content={title}/>
      <meta name="twitter:description" content={description}/>
      <meta name="twitter:image" content={image}/>
    </Head>
    {unavailable ? <><div id="navbar-container"/><main className="detail-page" id="detail-unavailable">
      <h1>Anuncio no disponible</h1><a href="/resultados.html">Explorar otros anuncios</a>
    </main><div id="footer-container"/></> :
      <><div style={{display:'contents'}} dangerouslySetInnerHTML={{__html:initialHTML(ad,images)}}/><script type="module" src="/detail-enhancements.js" /></>}
  </>
}
