import {esc as escaparHtml} from './utilidades-ui.js'
export const COLUMNAS_DETALLE = [
    'id', 'user_id', 'titulo', 'descripcion', 'precio', 'provincia', 'distrito', 'ubicacion',
    'url_portada', 'url_galeria', 'url_video', 'atributos_clave', 'fecha_publicacion', 'visitas',
    'is_sold'
].join(', ');

export function publicGallery(ad, origin) {
  const images = Array.isArray(ad.url_galeria) ? ad.url_galeria : [ad.url_galeria]
  const valid = images.filter(x=>typeof x==='string' && x.trim())
  if (!valid.length && ad.url_portada) valid.push(ad.url_portada)
  return valid.map(src => {
    if (/^https?:\/\//i.test(src)) return src
    return origin+'/storage/v1/object/public/imagenes_anuncios/'+src.split('/').map(encodeURIComponent).join('/')
  })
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
