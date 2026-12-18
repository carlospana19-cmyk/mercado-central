import Head from 'next/head'
import { COLUMNAS_TARJETA } from '../utilidades-ui'
import { tarjetaAnuncioHTML } from '../tarjeta-anuncio'
import { PAGE_SIZE, publicFields, validSeller, displayName, countText, since } from '../seller-public'

export async function getServerSideProps({req,res}) {
  res.setHeader('Cache-Control','private, no-store')
  const id = new URL(req.url,'https://localhost').searchParams.get('id')
  const missing = () => {
    res.statusCode = 404
    return {props:{missing:true}}
  }
  if (!validSeller(id)) return missing()
  const signal = AbortSignal.timeout(3000)
  async function read(table,params,count=false) {
    const url = new URL('/rest/v1/'+table,process.env.MC_PUBLIC_URL)
    url.search = new URLSearchParams(params)
    const headers = {apikey:process.env.MC_PUBLIC_KEY}
    if (count) headers.Prefer = 'count=exact'
    const response = await fetch(url,{headers,signal})
    if (!response.ok) throw Error('Consulta pública no disponible')
    return {rows:await response.json(),count:response.headers.get('content-range')?.split('/')[1]}
  }
  try {
    const filter = {user_id:'eq.'+id,activo:'eq.true'}
    const [profile,page,oldest] = await Promise.all([
      read('profiles',{id:'eq.'+id,select:publicFields,limit:'1'}),
      read('anuncios',{...filter,select:COLUMNAS_TARJETA+',imagenes(url_imagen)',order:'fecha_publicacion.desc,id.desc',limit:String(PAGE_SIZE)},true),
      read('anuncios',{...filter,select:'created_at',order:'created_at.asc.nullslast',limit:'1'})
    ])
    if (!profile.rows.length) return missing()
    const seller = profile.rows[0]
    return {props:{id,name:displayName(seller),photo:seller.url_foto_perfil || null,
      count:Number(page.count) || page.rows.length,from:since(oldest.rows[0]?.created_at),
      cards:page.rows.map(ad=>tarjetaAnuncioHTML(ad)).join('')}}
  } catch { return {props:{id}} }
}

export default function Seller({id,missing,name,photo,from,count,cards}) {
  const title = missing ? 'Vendedor no encontrado' : name ? 'Anuncios de '+name : 'Perfil del vendedor'
  const url = 'https://www.mercadoscentral.com/perfil-vendedor.html'+(id?'?id='+id:'')
  const hidden = {display:'none'}
  return <>
    <Head>
      <title>{title+' | Mercados Central'}</title>
      <link rel="canonical" href={url} id="mc-canonical"/>
      <meta name="robots" content="noindex, nofollow, noarchive"/>
      <meta property="og:title" content={title}/>
      <meta property="og:url" content={url}/>
      <meta property="og:image" content={photo || 'https://www.mercadoscentral.com/logo-mercado-central.png'}/>
    </Head>
    <div id="navbar-container"/>
    <main className="perfil-page">
      <a href="resultados.html" className="back-link"><i className="fas fa-arrow-left"/> Volver a anuncios</a>
      {missing ? <h1 id="seller-missing">{title}</h1> :
      <div className="perfil-layout">
        <aside className="perfil-side"><div className="perfil-card" id="perfil-card">
          <div className={'perfil-avatar'+(photo?' con-foto':'')} id="perfil-avatar">
            {photo ? <img src={photo} alt={name}/> : name?.trim().charAt(0).toUpperCase()}
          </div>
          <h1 className="perfil-nombre" id="perfil-nombre">{name || 'Cargando…'}</h1>
          <p className="perfil-sub">Vendedor en Mercados Central</p>
          <p className="perfil-desde" id="perfil-desde" style={from?undefined:hidden}>{from}</p>
          <p className="perfil-count" id="perfil-count">{count==null?'…':countText(count)}</p>
          <div className="perfil-contacto">
            <a className="btn-contact-wa" id="whatsapp-link" style={hidden}><i className="fab fa-whatsapp"/> Chat por WhatsApp</a>
            <a className="btn-secondary-contact" id="phone-link" style={hidden}><i className="fas fa-phone"/> Llamar</a>
          </div>
        </div></aside>
        <div className="perfil-main">
          <h2 className="perfil-seccion-titulo" id="perfil-anuncios-titulo">{title}</h2>
          <div id="perfil-anuncios" data-total={count} className="box-container results-grid" dangerouslySetInnerHTML={{__html:cards||''}}/>
          <div id="perfil-vacio" className="perfil-vacio" style={count===0?undefined:hidden}>
            <p>Este vendedor no tiene anuncios activos.</p><a href="index.html" className="btn-explorar">Explorar anuncios</a>
          </div>
          <button type="button" id="perfil-cargar-mas" className="btn-cargar-mas" style={count>PAGE_SIZE?undefined:hidden}>Cargar más</button>
        </div>
      </div>}
    </main>
    <div id="footer-container"/>
  </>
}
