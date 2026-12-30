import {esc as escaparHtml} from './utilidades-ui.js'
export const COLUMNAS_DETALLE = [
    'id', 'user_id', 'titulo', 'descripcion', 'precio', 'precio_original', 'provincia', 'distrito', 'ubicacion',
    'url_portada', 'url_galeria', 'url_video', 'atributos_clave', 'fecha_publicacion', 'visitas',
    'is_sold'
].join(', ');

export function publicGallery(ad, origin) {
  const gallery = Array.isArray(ad.url_galeria) ? ad.url_galeria : [ad.url_galeria]
  const sources = [ad.url_portada, ...gallery]
  const images = sources.flatMap(src => {
    if (typeof src !== 'string' || !src.trim()) return []
    src = src.trim()
    if (/^https?:\/\//i.test(src)) {
      try { const url = new URL(src); return url.username || url.password ? [] : [url.href] } catch { return [] }
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//')) return []
    return [origin+'/storage/v1/object/public/imagenes_anuncios/'+src.split('/').map(encodeURIComponent).join('/')]
  })
  return [...new Set(images)]
}

export function galleryMarkup(ad,galleryImages) {
    if (!galleryImages.length) return ''
    const FOTO_RESPALDO = 'img/placeholder.jpg'
        const tieneVarias = galleryImages.length >= 2;
        const badgeConteo = tieneVarias
            ? `<span class="mc-foto-conteo"><i class="fas fa-camera" aria-hidden="true"></i> ${galleryImages.length}</span>`
            : '';
        const btnAmpliar = `<button type="button" class="btn-ampliar" title="Ver en grande"><i class="fas fa-expand" aria-hidden="true"></i></button>`;

        let galleryHTML = `
            <div class="gallery-main">
                ${badgeConteo}
                <img id="main-product-image" src="${escaparHtml(galleryImages[0])}" alt="${escaparHtml(ad.titulo)}" loading="eager" onerror="this.onerror=null;this.src='${FOTO_RESPALDO}'">
                ${btnAmpliar}
            </div>
        `;

        if (tieneVarias) {
            galleryHTML += `
                <div class="gallery-thumbnails">
                    ${galleryImages.map((img, index) => `
                        <button type="button" class="thumbnail ${index === 0 ? 'active' : ''}" data-index="${index}">
                            <img src="${escaparHtml(img)}" alt="Miniatura ${index + 1}" loading="lazy" onerror="this.onerror=null;this.src='${FOTO_RESPALDO}'">
                        </button>
                    `).join('')}
                </div>
            `;
        }
    return galleryHTML
}
