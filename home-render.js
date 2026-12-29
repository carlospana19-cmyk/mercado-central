import { generateAttributesHTML, cleanLocationString } from './UIComponents.js'
import { urlDetalle, precioTexto, badgeDe, inicialDe, videoBotonHTML, esc, planVigente, pesoPlan, rebajaHTML, REBAJAS_VERIFICADAS } from './utilidades-ui.js'
import { generateLikeButtonHTML } from './like-button.js'

// Los atributos pueden incluir texto libre. Escapar antes de interpolar los chips.
function safeAttributes(value) {
    if (typeof value === 'string') return esc(value)
    if (Array.isArray(value)) return value.map(safeAttributes)
    if (value && typeof value === 'object') return Object.fromEntries(
        Object.entries(value).map(([k,v]) => [k, safeAttributes(v)]))
    return value
}

export function renderHome(ads, {rebajasVerificadas = REBAJAS_VERIFICADAS} = {}) {
    ads = [...new Map(ads.filter(ad => ad.activo !== false && !ad.is_sold).map(ad => [String(ad.id), ad])).values()];
    if (!ads.length) return '<p class="no-ads-message">Aún no hay publicaciones. ¡Sé el primero en publicar!</p>'
    let adsHTML = '';


    // Función interna para convertir URL de YouTube/Vimeo a embed
const getVideoEmbedUrl = (videoUrl) => {
    if (!videoUrl) return null;
    
    const youtubeRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
    const youtubeMatch = videoUrl.match(youtubeRegex);
    if (youtubeMatch) {
        return `https://www.youtube.com/embed/${youtubeMatch[1]}?rel=0&modestbranding=1`;
    }
    
    const vimeoRegex = /(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(\d+)/;
    const vimeoMatch = videoUrl.match(vimeoRegex);
    if (vimeoMatch) {
        return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
    }
    
    return null;
};

    // === FUNCIÓN PARA GENERAR SLIDE DE BANNER ELITE ===
    const generateEliteSlideHTML = (ad, index) => {
        // Fallback unificado de imagen
        let mainImage = null;
        if (ad.imagen_portada) {
            mainImage = ad.imagen_portada;
        } else if (ad.imagenes && ad.imagenes[0]?.url_imagen) {
            mainImage = ad.imagenes[0].url_imagen;
        } else if (ad.url_portada) {
            mainImage = ad.url_portada;
        } else if (Array.isArray(ad.url_galeria) && ad.url_galeria.length > 0) {
            mainImage = ad.url_galeria[0];
        } else {
            mainImage = 'https://via.placeholder.com/800x400?text=Sin+Imagen';
        }
        const priceFormatted = precioTexto(ad) || "A consultar";
        
        const vendorProfile = ad.profiles ? (Array.isArray(ad.profiles) ? ad.profiles[0] : ad.profiles) : null;
        const vendorPhoto = vendorProfile?.url_foto_perfil;
        const vendorName = vendorProfile?.nombre_negocio || 'Vendedor';
        const vendorId = vendorProfile?.id;
        
        const starsDisplay = '';
        
        // Atributos reales del anuncio (año, kilometraje, habitaciones, m², etc.) con sus iconos.
        // generateAttributesHTML devuelve <span><i class="fas fa-..."></i> valor</span> SIN clase en el span:
        // la clase del chip se agrega al <span> (no se toca la del <i>, que es el icono).
        let atributosReales = ad.atributos_clave;
        if (typeof atributosReales === 'string') {
            try { atributosReales = JSON.parse(atributosReales); } catch (e) { atributosReales = null; }
        }
        const attributesHTML = atributosReales
            ? generateAttributesHTML(safeAttributes(atributosReales), ad.categoria, ad.subcategoria || atributosReales.subcategoria)
            : '';
        const attributeMatches = attributesHTML.match(/<span[^>]*>.*?<\/span>/g) || [];
        const chipsAtributos = attributeMatches.slice(0, 3).map(attr => {
            return attr.replace(/^<span[^>]*>/, '<span class="elite-attribute">');
        });

        // Cantidad de fotos (portada + galería, sin duplicados) con su icono de cámara
        const fotosAnuncio = [];
        if (ad.url_portada && String(ad.url_portada).trim() !== '' && !String(ad.url_portada).includes('placeholder')) {
            fotosAnuncio.push(ad.url_portada);
        }
        if (Array.isArray(ad.url_galeria)) {
            ad.url_galeria.forEach(u => { if (u && String(u).trim() !== '' && !fotosAnuncio.includes(u)) fotosAnuncio.push(u); });
        }
        const numFotos = fotosAnuncio.length;
        const chipFotos = numFotos > 0
            ? `<span class="elite-attribute"><i class="fas fa-camera"></i> ${numFotos} ${numFotos === 1 ? 'foto' : 'fotos'}</span>`
            : '';

        const eliteAttributes = chipsAtributos.concat(chipFotos ? [chipFotos] : []).join('');

        // Descripción: sin etiquetas HTML y escapada
        const descripcionLimpia = String(ad.descripcion ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        const descripcionHTML = descripcionLimpia
            ? `<div class="elite-banner-desc">${esc(descripcionLimpia)}</div>`
            : '';
        
        const urgentBadge = ad.enhancements?.is_urgent 
            ? '<span class="elite-badge-urgent"><i class="fas fa-bolt"></i> URGENTE</span>' 
            : '';
        
        const soldBadge = ad.is_sold 
            ? '<span class="elite-badge-sold"><i class="fas fa-check-circle"></i> VENDIDO</span>' 
            : '';
        
        const soldClass = ad.is_sold ? 'elite-banner-sold' : '';
        const activeClass = index === 0 ? 'active' : '';
        
        const videoUrl = ad.url_video;
        const isVideo = videoUrl && (videoUrl.includes('.mp4') || videoUrl.includes('.webm') || videoUrl.includes('.mov'));
        
        const sponsoredTag = ad.is_sponsored 
            ? '<span class="sponsored-tag"><i class="fas fa-ad"></i> Patrocinado</span>' 
            : '';
        
        const organicTag = '';
        
        let mediaHTML = '';
        if (isVideo) {
            mediaHTML = `
                <div class="elite-banner-video-container">
                    <video autoplay muted loop playsinline class="elite-video-bg" id="elite-video-${esc(ad.id)}">
                        <source src="${esc(videoUrl)}" type="video/mp4">
                    </video>
                    <div class="video-playing-indicator">
                        <i class="fas fa-circle"></i> Video
                    </div>
                </div>`;
        } else {
            mediaHTML = `
                <div class="elite-banner-image">
                    <img src="${esc(mainImage)}" alt="${esc(ad.titulo)}" loading="${index === 0 ? 'eager' : 'lazy'}">
                </div>`;
        }

        return `
        <div class="elite-banner-slide ${activeClass}" data-slide-index="${index}" data-has-video="${isVideo}">
            <div class="elite-banner ${soldClass}" data-ad-id="${esc(ad.id)}" data-anuncio-id="${esc(ad.id)}">
                ${sponsoredTag}
                ${organicTag}
                ${urgentBadge}
                ${soldBadge}
                ${mediaHTML}
                <div class="elite-banner-content">
                    <div class="elite-banner-price">${esc(priceFormatted)}${rebajaHTML(ad, rebajasVerificadas)}</div>
                    <h3 class="elite-banner-title">${esc(ad.titulo)}</h3>
                    <div class="elite-banner-location">
                        <i class="fas fa-map-marker-alt"></i>
                        ${esc(cleanLocationString(ad.corregimiento ? ad.corregimiento + ', ' : '' + (ad.distrito || ad.ubicacion || '') + ', ' + (ad.provincia || 'N/A')))}
                    </div>
                    ${descripcionHTML}
                    <div class="elite-banner-attributes">
                        ${eliteAttributes}
                    </div>
                    <div class="elite-banner-seller">
                        <div class="elite-seller-avatar ${vendorPhoto ? 'has-image' : ''}">
                            ${vendorPhoto ? `<img src="${esc(vendorPhoto)}" alt="${esc(vendorName)}">` : ''}
                        </div>
                        <div class="elite-seller-info">
                            <span class="elite-seller-name">${esc(vendorName)}</span>
                            <span class="elite-seller-rating" data-rating-id="${esc(vendorId)}">${starsDisplay}</span>
                        </div>
                    </div>
                    <a href="detalle-producto.html?id=${encodeURIComponent(ad.id)}&chat=true" class="elite-banner-btn" onclick="event.stopPropagation();">
                        <i class="fas fa-comment-dots"></i>
                        Contactar
                    </a>
                </div>
            </div>
        </div>`;
    };

    // === FUNCIÓN PARA GENERAR INDICADORES DE PROGRESO ===
    const generateProgressIndicators = (count) => {
        let indicators = '';
        for (let i = 0; i < count; i++) {
            const activeClass = i === 0 ? 'active' : '';
            indicators += `<div class="elite-progress-bar ${activeClass}" data-progress-index="${i}"><div class="progress-fill"></div></div>`;
        }
        return indicators;
    };

    const generateCardHTML = (ad) => {
        // Fallback unificado de imagen (mismos campos reales de Supabase)
        let allImages = [];
        if (ad.imagen_portada) {
            allImages = [ad.imagen_portada];
        } else if (ad.imagenes && ad.imagenes[0]?.url_imagen) {
            allImages = [ad.imagenes[0].url_imagen, ...(ad.url_galeria || [])];
        } else if (ad.url_portada) {
            allImages = [ad.url_portada, ...(ad.url_galeria || [])];
        } else if (Array.isArray(ad.url_galeria)) {
            allImages = ad.url_galeria;
        }
        allImages = [...new Set(allImages.filter(Boolean))];
        const videoEmbedUrl = getVideoEmbedUrl(ad.url_video);

        const soldClass = ad.is_sold ? 'card-sold' : '';
        const dataAdId = `data-ad-id="${esc(ad.id)}" data-anuncio-id="${esc(ad.id)}" data-is-sold="${ad.is_sold ? 'true' : 'false'}"`;
        const dataCategory = ad.categoria ? `data-category="${esc(ad.categoria)}"` : '';

        // Corona por plan sobre la foto (restaurada del historial, igual que tarjeta-anuncio.js)
        let coronaHTML = '';
        const planCorona = planVigente(ad); // solo cuenta si featured_until está en el futuro
        if (planCorona === 'basico') {
            coronaHTML = '<div class="card-crown-badge" aria-hidden="true"><i class="fas fa-crown crown-bronze"></i></div>';
        } else if (planCorona === 'premium') {
            coronaHTML = '<div class="card-crown-badge" aria-hidden="true"><i class="fas fa-crown crown-silver"></i></div>';
        } else if (planCorona === 'top' || planCorona === 'destacado') {
            coronaHTML = '<div class="card-crown-badge" aria-hidden="true"><i class="fas fa-crown crown-gold"></i></div>';
        } else if (planCorona === 'elite') {
            coronaHTML = '<div class="card-crown-badge" aria-hidden="true"><i class="fas fa-gem crown-diamond"></i></div>';
        }
        const coronaClase = coronaHTML ? 'con-corona' : '';

        // Sobre la foto queda SOLO la píldora "Urgente" (además de la corona por plan).
        // "Destacado" y "Nuevo" pasan al cuerpo blanco, pegados al título — nunca sobre la imagen.
        const pildorasFoto = [];
        if (ad.enhancements && ad.enhancements.is_urgent) {
            pildorasFoto.push('<span class="mc-badge mc-badge-urgente"><i class="fas fa-clock"></i> Urgente</span>');
        }
        const badgesHTML = pildorasFoto.length ? `<div class="mc-badges">${pildorasFoto.join('')}</div>` : '';
        const estados = badgeDe(ad);
        const estadosHTML = estados.length ? `<div class="mc-card-estados">${estados.map(b => `<span class="${b.clase}">${b.texto}</span>`).join('')}</div>` : '';

        // Estado "Vendido" (overlay informativo, no botón)
        const soldBadgeHome = ad.is_sold ? '<span class="badge-sold-home" title="Vendido"><i class="fas fa-check-circle"></i> VENDIDO</span>' : '';

        // FASE 1-B: foto ESTÁTICA (siempre la primera); el carrusel vive solo en la página de detalle
        const totalFotos = allImages.length;
        const conteoFotosHTML = totalFotos >= 2 ? `<span class="mc-foto-conteo"><i class="fas fa-camera" aria-hidden="true"></i> ${totalFotos}</span>` : '';
        const fotoHTML = totalFotos > 0
            ? `<img src="${esc(allImages[0])}" alt="${esc(ad.titulo)}" loading="lazy">`
            : `<div class="mc-card-foto-vacia" aria-hidden="true">${esc(inicialDe(ad.titulo))}</div>`;

        // Precio en B/. (o "A consultar") y ubicación en una línea
        const precio = precioTexto(ad);
        const ubicacion = cleanLocationString((ad.distrito || ad.ubicacion || '') + ', ' + (ad.provincia || 'Panamá'));

        // FASE 1: tarjeta completa clicable → detalle-producto.html?id=... (sin botones encima de la foto)
        return `
            <div class="mc-card card ${soldClass} ${coronaClase}" ${dataAdId} ${dataCategory} data-url="${esc(urlDetalle(ad.id))}" role="link" tabindex="0" aria-label="${esc(ad.titulo)}">
                ${badgesHTML}
                ${soldBadgeHome}
                ${coronaHTML}
                <div class="mc-card-foto ${ad.is_sold ? 'image-sold' : ''}">${conteoFotosHTML}${fotoHTML}${videoBotonHTML(ad)}</div>
                <div class="mc-card-cuerpo">
                    <div class="mc-card-precio">
                        <span class="${precio ? 'mc-precio-valor' : 'mc-precio-vacio'}">${esc(precio || 'A consultar')}</span>
                        ${generateLikeButtonHTML(esc(ad.id), 0, false)}
                    </div>
                    ${rebajaHTML(ad, rebajasVerificadas)}
                    <h3 class="mc-card-titulo">${esc(ad.titulo)}</h3>
                    ${estadosHTML}
                    <p class="mc-card-meta"><i class="fas fa-map-marker-alt" aria-hidden="true"></i><span>${esc(ubicacion)}</span></p>
                </div>
            </div>`;
    };

    // --- EL EMBUDO DE CASCADA PERFECTA ---

    // 1. Traemos 100 anuncios de Supabase (o más)
                const allGoldAds = ads.filter(ad => planVigente(ad) === 'destacado').sort((a, b) => {
        const dateA = new Date(a.created_at || a.fecha_publicacion || 0);
        const dateB = new Date(b.created_at || b.fecha_publicacion || 0);
        return (dateB - dateA || 0) || String(a.id).localeCompare(String(b.id), "en", {numeric:true}); // Los más recientes primero
    });

    // Si no hay Destacados, no regalar el escaparate contratado.
    if (!allGoldAds.length) {
        const recent = [...ads].sort((a,b) => pesoPlan(b)-pesoPlan(a) || (new Date(b.created_at || b.fecha_publicacion || 0)-new Date(a.created_at || a.fecha_publicacion || 0)) || String(a.id).localeCompare(String(b.id), "en", {numeric:true}));
        return `<div class="main-content-wrapper"><div class="section-header-golden"><h2 class="header-title-golden">Anuncios recientes</h2></div><div class="ads-row row-3-cols">${recent.map(generateCardHTML).join('')}</div></div>`;
    }
    // Nivel 1: BANNER PRINCIPAL (Los 5 más recientes)
    const bannerAds = allGoldAds.slice(0, 5);

    // Nivel 2: CUADRÍCULA DE IMPACTO (Los siguientes 6)
    const gridAds = allGoldAds.slice(5, 11);

    // Nivel 3: LOS CARRUSELES (A partir del 11 en adelante)
    const adsForCarousels = allGoldAds.slice(11);

    // Filtramos por categoría
    const vehiculosAll = adsForCarousels.filter(ad => ['Vehículos', 'Autos', 'Motos'].includes(ad.categoria));
    const inmueblesAll = adsForCarousels.filter(ad => ['Inmuebles', 'Bienes Raíces'].includes(ad.categoria));
    const destacadosAll = adsForCarousels.filter(ad => !['Vehículos', 'Autos', 'Motos', 'Inmuebles', 'Bienes Raíces'].includes(ad.categoria));

    // Llenamos los carruseles (MÁXIMO 15)
    const carruselVehiculos = vehiculosAll;
    const carruselInmuebles = inmueblesAll;
    const carruselDestacados = destacadosAll;

    // === RENDER FASE 1: BANNER ELITE ===
    if (bannerAds.length > 0) {
        const hasMultipleSlides = bannerAds.length > 1;

        adsHTML += `
        <div class="main-content-wrapper">
            <div class="elite-banner-container">
                <div class="elite-banner-label">
                    <span class="elite-label-text"><i class="fas fa-crown"></i> Recién Agregado</span>
                </div>
                <div class="elite-slider-wrapper" id="elite-slider">
                    ${bannerAds.map((ad, index) => generateEliteSlideHTML(ad, index)).join('')}
                    ${hasMultipleSlides ? `
                        <button class="elite-slider-nav prev" aria-label="Anterior"><i class="fas fa-chevron-left"></i></button>
                        <button class="elite-slider-nav next" aria-label="Siguiente"><i class="fas fa-chevron-right"></i></button>
                        <div class="elite-progress-indicators">${generateProgressIndicators(bannerAds.length)}</div>
                    ` : ''}
                </div>
            </div>`;
    }

    // === RENDER FASE 2: COLUMNAS DE IMPACTO (6 tarjetas) ===
    if (gridAds && gridAds.length > 0) {
        // Fila 1 de impacto (3 tarjetas)
        // Una sola cuadrícula con las 6 tarjetas: el CSS decide las columnas
        // (escritorio: 3 + 3, móvil: 2 + 2 + 2).
        const impactAds = gridAds.slice(0, 6);
        if (impactAds.length > 0) {
            adsHTML += `<div class="ads-row row-3-cols">${impactAds.map(ad => generateCardHTML(ad)).join('')}</div>`;
        }
        // Cerramos el main-content-wrapper si se abrió en el banner
        if (bannerAds.length > 0) {
            adsHTML += `</div>`;
        }
    } else if (bannerAds.length > 0) {
        // Si hay banner pero no grid, cerramos el wrapper
        adsHTML += `</div>`;
    }

    // === RENDER CARRUSEL VEHÍCULOS (Máximo 15) ===
    if (carruselVehiculos.length > 0) {
        adsHTML += `
        <div class="section-header-golden">
            <div class="header-line-golden"></div>
            <h2 class="header-title-golden">VEHÍCULOS DESTACADOS</h2>
            <div class="header-line-golden"></div>
        </div>
        <div class="carousel-row-wrapper">
            <div class="swiper row-carousel row-4-swiper" id="row-carousel-vehiculos">
                <div class="swiper-wrapper">
                    ${carruselVehiculos.map(ad => `<div class="swiper-slide">${generateCardHTML(ad)}</div>`).join('')}
                </div>
            </div>
            <button class="row-nav-prev row-nav-4" aria-label="Anterior"><i class="fas fa-chevron-left"></i></button>
            <button class="row-nav-next row-nav-4" aria-label="Siguiente"><i class="fas fa-chevron-right"></i></button>
        </div>`;
    }

    // === RENDER CARRUSEL INMUEBLES (Máximo 15) ===
    if (carruselInmuebles.length > 0) {
        adsHTML += `
        <div class="section-header-golden">
            <div class="header-line-golden"></div>
            <h2 class="header-title-golden">BIENES RAÍCES DESTACADOS</h2>
            <div class="header-line-golden"></div>
        </div>
        <div class="carousel-row-wrapper">
            <div class="swiper row-carousel row-4-swiper" id="row-carousel-inmuebles">
                <div class="swiper-wrapper">
                    ${carruselInmuebles.map(ad => `<div class="swiper-slide">${generateCardHTML(ad)}</div>`).join('')}
                </div>
            </div>
            <button class="row-nav-prev row-nav-4" aria-label="Anterior"><i class="fas fa-chevron-left"></i></button>
            <button class="row-nav-next row-nav-4" aria-label="Siguiente"><i class="fas fa-chevron-right"></i></button>
        </div>`;
    }

    // === RENDER CARRUSEL MÁS DESTACADOS (Máximo 15) ===
    if (carruselDestacados.length > 0) {
        adsHTML += `
        <div class="section-header-golden">
            <div class="header-line-golden"></div>
            <h2 class="header-title-golden">MÁS DESTACADOS</h2>
            <div class="header-line-golden"></div>
        </div>
        <div class="carousel-row-wrapper">
            <div class="swiper row-carousel row-4-swiper" id="row-carousel-premium">
                <div class="swiper-wrapper">
                    ${carruselDestacados.map(ad => `<div class="swiper-slide">${generateCardHTML(ad)}</div>`).join('')}
                </div>
            </div>
            <button class="row-nav-prev row-nav-4" aria-label="Anterior"><i class="fas fa-chevron-left"></i></button>
            <button class="row-nav-next row-nav-4" aria-label="Siguiente"><i class="fas fa-chevron-right"></i></button>
        </div>`;
    }

    return adsHTML
}
