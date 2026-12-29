// utilidades-ui.js — Ayudantes de presentación para las tarjetas (FASE 1) y fecha relativa (FASE 4).
// Funciones puras, sin dependencias de Supabase. Usadas por home-logic.js y results-logic.js.

// Escapa texto para interpolarlo en HTML (contenido y atributos). Úsalo en TODO valor
// que venga de la base de datos y se inserte en una plantilla con innerHTML.
export function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// Columnas de `anuncios` que consumen las tarjetas públicas (home, resultados, relacionados).
// NUNCA usar select('*'): arrastraría embedding, contact_*, lat/long, créditos IA, etc.
// Si una tarjeta sale sin dato, añade aquí la columna que falta.
export const COLUMNAS_TARJETA = [
    'id', 'user_id', 'titulo', 'descripcion', 'precio', 'precio_original', 'categoria', 'subcategoria',
    'provincia', 'distrito', 'ubicacion',
    // direccion_exacta NO va aquí: es la dirección física del vendedor y
    // viajaría al navegador sin sesión. Si el comprador la necesita, se
    // revela con sesión al hacer clic, como el teléfono.
    'url_portada', 'url_galeria', 'url_video', 'atributos_clave', 'enhancements',
    'is_sold', 'activo', 'created_at', 'fecha_publicacion',
    'featured_plan', 'featured_until', 'plan_priority', 'visitas'
].join(', ');

// REGLA: `featured_plan` dice QUÉ plan compró el anuncio; `featured_until` dice SI ESTÁ VIGENTE.
// Solo la segunda decide. Sin featured_until futuro (null, inválido o vencido) = gratis.
export function destacadoVigente(anuncio) {
    const hasta = anuncio && anuncio.featured_until;
    if (!hasta) return false;
    const t = new Date(hasta).getTime();
    return isFinite(t) && t > Date.now();
}

// Plan efectivo en minúsculas: el comprado si está vigente, 'free' si no.
export function planVigente(anuncio) {
    if (!destacadoVigente(anuncio)) return 'free';
    const p = String(anuncio.featured_plan || '').toLowerCase().trim();
    return p === 'top' ? 'destacado' : ['basico', 'premium', 'destacado'].includes(p) ? p : 'free';
}

// URL real del detalle de un anuncio (la misma que ya usa search-global.js y las tarjetas actuales).
export function urlDetalle(idAnuncio) {
    return `detalle-producto.html?id=${encodeURIComponent(idAnuncio)}`;
}

// Devuelve "B/. 450" con el precio real, o null si no hay precio (entonces la tarjeta muestra "A consultar").
export function precioTexto(anuncio) {
    const bruto = anuncio ? anuncio.precio : null;
    if (bruto === null || bruto === undefined || bruto === '') return null;
    const precio = Number(bruto);
    if (!isFinite(precio) || precio <= 0) return null;
    return 'B/. ' + precio.toLocaleString('es-PA');
}


export function pesoPlan(ad) {
    return {free:0, basico:1, premium:2, destacado:3}[planVigente(ad)] ?? 0;
}

// Precio anterior registrado en BD; activar presentación solo tras validar
// el mecanismo de escritura en servidor. No se acepta precio de referencia del formulario.
export function rebajaPrecio(ad) {
    const anterior = Number(ad?.precio_original);
    const actual = Number(ad?.precio);
    if (ad?.is_sold || !Number.isFinite(anterior) || !Number.isFinite(actual) || actual <= 0 || anterior <= actual) return null;
    const porcentaje = Math.floor((anterior - actual) / anterior * 100 + 1e-9);
    if (porcentaje < 1) return null;
    return {anterior: precioTexto({precio:anterior}), porcentaje};
}
export const REBAJAS_VERIFICADAS = false; // Habilitar SOLO al aplicar y verificar el SQL de revisión.
export function rebajaHTML(ad, verified = REBAJAS_VERIFICADAS) {
    const r = verified ? rebajaPrecio(ad) : null;
    return r ? `<span class="mc-price-drop"><del aria-label="Precio anterior">${esc(r.anterior)}</del><span class="mc-price-drop-label" title="Precio reducido">−${r.porcentaje}%</span></span>` : '';
}

// "Nuevo": el anuncio tiene menos de 24 horas (usa created_at o fecha_publicacion, campos reales).
export function esNuevo(anuncio) {
    const fecha = anuncio && (anuncio.created_at || anuncio.fecha_publicacion);
    if (!fecha) return false;
    const t = new Date(fecha).getTime();
    if (!isFinite(t)) return false;
    return (Date.now() - t) < 24 * 60 * 60 * 1000;
}

// Badges flotantes de la tarjeta, SOLO si aplican (usa campos reales; no inventa esquemas):
//  - "Destacado": plan de anuncio destacado según featured_plan (destacado/top/elite son los
//    niveles dorados/diamante que hoy ya reciben corona en el sitio).
//  - "Nuevo": publicado hace menos de 24 horas.
// Si no hay campo de verificación de vendedor, no se devuelve ningún badge de ese tipo (pendiente).
export function badgeDe(anuncio) {
    const badges = [];
    const plan = planVigente(anuncio);
    if (plan === 'destacado' || plan === 'top' || plan === 'elite') {
        badges.push({ clase: 'mc-badge mc-badge-destacado', texto: 'Destacado' });
    }
    if (esNuevo(anuncio)) {
        badges.push({ clase: 'mc-badge mc-badge-nuevo', texto: 'Nuevo' });
    }
    return badges;
}

// ============================================
// VIDEO EN LA TARJETA (plan destacado): botón "▶ Video" sobre la foto.
// Al pulsarlo, la foto se reemplaza por el reproductor embebido (YouTube/Vimeo)
// SIN navegar al detalle. Click-to-play: no se carga ningún iframe hasta pulsar.
// ============================================

// Convierte una URL de YouTube/Vimeo a su URL de embed (null si no es válida).
// El id se extrae con regex estricta, así que el resultado es seguro para un src.
export function getVideoEmbedUrl(videoUrl) {
    if (!videoUrl || typeof videoUrl !== 'string') return null;
    const url = videoUrl.trim();

    const youtubeMatch = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (youtubeMatch) {
        return `https://www.youtube.com/embed/${youtubeMatch[1]}?rel=0&modestbranding=1`;
    }

    const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeoMatch) {
        return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
    }

    return null;
}

// HTML del botón "▶ Video" ('' si el anuncio no tiene un video válido).
export function videoBotonHTML(anuncio) {
    const embed = getVideoEmbedUrl(anuncio && anuncio.url_video);
    if (!embed) return '';
    return `<button type="button" class="mc-video-play" data-embed="${embed.replace(/&/g, '&amp;')}" aria-label="Reproducir video del anuncio"><i class="fas fa-play" aria-hidden="true"></i> Video</button>`;
}

// Un solo listener delegado en captura (se instala una vez por página): corre ANTES
// que los listeners de cada grilla, así que el clic en el botón nunca abre el detalle.
if (typeof document !== 'undefined' && !window.__mcVideoPlayInit) {
    window.__mcVideoPlayInit = true;

    document.addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest('.mc-video-play');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();

        const foto = btn.closest('.mc-card-foto');
        const src = btn.dataset.embed;
        if (!foto || !src) return;

        const iframe = document.createElement('iframe');
        iframe.src = src + (src.includes('?') ? '&' : '?') + 'autoplay=1';
        iframe.title = 'Video del anuncio';
        iframe.allow = 'autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        iframe.allowFullscreen = true;
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        foto.replaceChildren(iframe);
    }, true);

    // Enter/Espacio sobre el botón no debe disparar la navegación de la tarjeta
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest && e.target.closest('.mc-video-play')) e.stopPropagation();
    }, true);
}

// Inicial del título para el fondo gris cuando el anuncio no tiene foto.
export function inicialDe(texto) {
    const t = (texto || '').trim();
    return t ? t.charAt(0).toUpperCase() : 'M';
}

// ============================================
// FASE 2: iconos y colores pastel suaves por categoría.
// Las claves son los nombres REALES de la tabla `categorias` (en minúsculas,
// con y sin acentos por si acaso). El naranja #FA6406 queda reservado para
// el hover/activo (ver mc-categorias.css) — nada de tonos teal.
// ============================================
const CATEGORIA_ICONOS = {
    'inmuebles': 'fa-house', 'bienes raices': 'fa-house', 'bienes raíces': 'fa-house',
    'vehículos': 'fa-car', 'vehiculos': 'fa-car',
    'electrónica': 'fa-mobile-screen-button', 'electronica': 'fa-mobile-screen-button',
    'hogar y muebles': 'fa-couch',
    'moda y belleza': 'fa-shirt',
    'deportes y hobbies': 'fa-dumbbell',
    'mascotas': 'fa-paw',
    'servicios': 'fa-screwdriver-wrench',
    'negocios': 'fa-briefcase',
    'comunidad': 'fa-people-group'
};

const CATEGORIA_COLORES = {
    'inmuebles': { fondo: '#E8F1FD', icono: '#2F6FED' },
    'bienes raices': { fondo: '#E8F1FD', icono: '#2F6FED' },
    'bienes raíces': { fondo: '#E8F1FD', icono: '#2F6FED' },
    'vehículos': { fondo: '#FDECEA', icono: '#D9534F' },
    'vehiculos': { fondo: '#FDECEA', icono: '#D9534F' },
    'electrónica': { fondo: '#EDEFFF', icono: '#5B5BD6' },
    'electronica': { fondo: '#EDEFFF', icono: '#5B5BD6' },
    'hogar y muebles': { fondo: '#FCF1E4', icono: '#B9770E' },
    'moda y belleza': { fondo: '#FDEDF3', icono: '#D64F8E' },
    'deportes y hobbies': { fondo: '#E9F7EE', icono: '#2F9E5B' },
    'mascotas': { fondo: '#FFF6E5', icono: '#DE9A26' },
    'servicios': { fondo: '#EEF1F4', icono: '#4A5568' },
    'negocios': { fondo: '#F1EDFB', icono: '#7C5CD6' },
    'comunidad': { fondo: '#FDEEE9', icono: '#C05621' }
};

export function iconoCategoria(nombre) {
    const clave = String(nombre || '').trim().toLowerCase();
    return CATEGORIA_ICONOS[clave] || 'fa-tag';
}

export function colorCategoria(nombre) {
    const clave = String(nombre || '').trim().toLowerCase();
    return CATEGORIA_COLORES[clave] || { fondo: '#F3F4F6', icono: '#374151' };
}