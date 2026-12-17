// Piloto aislado. El cliente conserva el control de carruseles, favoritos y reseñas.
const fs = require('node:fs');
const path = require('node:path');
const page = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const config = fs.readFileSync(path.join(process.cwd(), 'supabase-client.js'), 'utf8');
// Reutilizar únicamente la clave pública de la web, con las mismas políticas RLS.
const key = config.match(/const supabaseAnonKey\s*=\s*['"](sb_publishable_[\w-]+)['"]/)?.[1];
const origin = config.match(/const supabaseUrl\s*=\s*['"](https:\/\/[a-z0-9]+\.supabase\.co)/)?.[1];
const esc = value => String(value ?? '').replace(/[&<>"']/g, x => '&#'+x.charCodeAt(0)+';');

async function list(featured, signal) {
  const url = new URL('/rest/v1/anuncios', origin);
  url.search = new URLSearchParams({
    select:'id,titulo,precio,provincia,distrito,url_portada,url_galeria,is_sold,imagenes(url_imagen)',
    activo:'eq.true', order:'created_at.desc', limit:'11',
    ...(featured ? {featured_plan:'eq.destacado', featured_until:'gt.'+new Date().toISOString()} : {})
  });
  const r = await fetch(url, {headers:{apikey:key}, signal});
  if (!r.ok) throw Error('HTTP '+r.status);
  return r.json();
}

function render(ad, hero) {
  const title = esc(ad.titulo);
  const price = ad.is_sold ? 'Vendido' : Number(ad.precio)>0 ?
    'B/. '+Number(ad.precio).toLocaleString('es-PA') : 'A consultar';
  const place = esc([ad.distrito, ad.provincia].filter(Boolean).join(', '));
  const src = [ad.url_portada,ad.imagenes?.[0]?.url_imagen,ad.url_galeria?.[0]]
    .find(x => typeof x==='string' && /^https:\/\//i.test(x));
  const image = src ? '<img loading="lazy" alt="" src="'+esc(src)+'">' : '';
  const href = ad.is_sold ? '' : 'href="/detalle-producto.html?id='+encodeURIComponent(ad.id)+'"';
  if (hero) return `<div class="elite-banner-container">
    <div class="elite-banner-label"><span class="elite-label-text">Recién Agregado</span></div>
    <div class="elite-slider-wrapper"><div class="elite-banner-slide active">
    <a class="elite-banner" ${href}><div class="elite-banner-image">${image}</div>
    <div class="elite-banner-content"><div class="elite-banner-price">${price}</div>
    <h3 class="elite-banner-title">${title}</h3><div class="elite-banner-location">${place}</div>
    </div></a></div></div></div>`;
  return `<a class="mc-card card" ${href}><div class="mc-card-foto">${image}</div>
    <div class="mc-card-cuerpo"><div class="mc-card-precio"><span class="mc-precio-valor">${price}</span></div>
    <h3 class="mc-card-titulo">${title}</h3><p class="mc-card-meta">${place}</p></div></a>`;
}

module.exports = async function handler(req,res) {
  const start = Date.now();
  let rows = [], status = 'ok';
  try {
    if (!key || !origin) throw Error('config');
    const signal = AbortSignal.timeout(2200);
    rows = await list(true, signal);
    if (!rows.length) rows = await list(false, signal);
  } catch (e) {
    status = 'fallback';
    console.warn('Portada SSR',e.name);
  }
  const cards = rows.slice(5).map(ad=>render(ad,false)).join('');
  const html = rows.length ? '<div class="main-content-wrapper" data-ssr="portada">'+
    render(rows[0],true)+(cards ? '<div class="ads-row row-3-cols">'+cards+'</div>' : '')+'</div>' : '';
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
  res.setHeader('Server-Timing','portada;dur='+(Date.now()-start)+';desc="'+status+'"');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end(page.replace('<head>','<head><base href="/">').replaceAll('href="#','href="/api/portada#')
    .replace('<div class="box-container"></div>',()=>'<div class="box-container">'+html+'</div>'));
};
