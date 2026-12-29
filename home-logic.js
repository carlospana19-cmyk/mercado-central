// home-logic.js - VERSIÓN DE DIAGNÓSTICO

import { supabase } from './supabase-client.js';
import { renderHome } from './home-render.js';
import { initializeAllCardLikes } from './likes-logic.js';
import {urlDetalle, esc, COLUMNAS_TARJETA} from './utilidades-ui.js';
import { getSellerReviewStats } from './reviews-logic.js';
import { HERO_ADS } from './hero-ads.js';
import { observarImpresiones } from './impresiones.js';

export function initializeHomePage() {

    console.log("SENSOR 1: initializeHomePage() se ha ejecutado.");

    // Inicializar carrusel del hero
    initializeHeroCarousel();

    async function loadFeaturedAds() {
        console.log("SENSOR 2: loadFeaturedAds() ha comenzado.");

        const container = document.querySelector('#products .box-container');
        if (!container) {
            console.error("FALLO CRÍTICO: No se encontró el contenedor '#products .box-container'.");
            return;
        }

       
        // === PUBLICIDAD DEL HERO (hero-ads.js) ===
        const hoy = new Date().toISOString().split('T')[0];
        const adsActivos = HERO_ADS.filter(ad =>
            ad.activo &&
            (!ad.fecha_inicio || ad.fecha_inicio <= hoy) &&
            (!ad.fecha_fin || ad.fecha_fin >= hoy)
        );
               if (adsActivos.length > 0) {
            const slidesHTML = adsActivos.map(ad => {
                const imgSrc = window.innerWidth <= 768
                    ? ([ad.imagen, ad.imagen_movil].find(u => u && u.startsWith('http')) || ad.imagen)
                    : ad.imagen;
                let media = '';
                if (ad.tipo === 'video' && ad.video) {
                    media = `
                        <video class="hero-ad-img" autoplay muted loop playsinline src="${esc(ad.video)}"></video>`;
                } else {
                    media = `
                        <img class="hero-ad-img" src="${esc(imgSrc)}" alt="${esc(ad.empresa || 'Publicidad')}" loading="eager">`;
                }
                // Solo enlaces http(s): un "javascript:..." en href ejecutaría código al hacer clic
                const linkSeguro = /^https?:\/\//i.test(String(ad.link || '').trim()) ? String(ad.link).trim() : '';
                const cta = (linkSeguro && ad.tipo !== 'link')
                    ? `<a class="hero-ad-cta" href="${esc(linkSeguro)}" target="_blank" rel="noopener">${esc(ad.texto_cta || 'Conocer más')} <i class="fas fa-arrow-right"></i></a>` : '';
                return `
                    <div class="swiper-slide">
                        ${media}
                        <span class="hero-ad-badge">Patrocinado</span>
                        ${cta}
                    </div>`;
            }).join('');
            const heroSlidesEl = document.getElementById('hero-slides');
            if (heroSlidesEl) {
                // Con el hero estático (FASE 1-D) este contenedor ya no existe:
                // la publicidad del hero queda sin lugar hasta que se reincorpore.
                heroSlidesEl.innerHTML = slidesHTML;
                document.querySelector('.hero-text-content')?.remove();
                document.querySelector('.hero-search')?.classList.add('has-paid-ad');
            }

            if (heroSlidesEl && document.querySelector('.hero-swiper') && typeof Swiper !== 'undefined') {
                if (window.heroSwiper) window.heroSwiper.destroy();
                window.heroSwiper = new Swiper('.hero-swiper', {
                    loop: adsActivos.length > 1,
                    autoplay: { delay: 5000, disableOnInteraction: false },
                    pagination: { el: '.hero-swiper .swiper-pagination', clickable: true },
                    effect: 'fade',
                    fadeEffect: { crossFade: true }
                });
            }
            // La publicidad patrocinada no cancela las tarjetas contratadas.
        }
        try {
            // Si la portada trae HTML del servidor, conservar sus nodos.
            if (!container.hasAttribute('data-ssr')) {
                let { data: premiumAds, error: premiumError } = await supabase
                    .from('anuncios')
                    .select(`${COLUMNAS_TARJETA}, imagenes(url_imagen), profiles(id, nombre_negocio, url_foto_perfil, nombre_completo)`)
                    .eq('activo', true)
                    .or('is_sold.is.null,is_sold.eq.false')
                    .in('featured_plan', ['destacado', 'top'])
                    .gt('featured_until', new Date().toISOString())
                    .order('created_at', { ascending: false }).order('id', { ascending: true })
                    .limit(100);
    
                if (premiumError) throw premiumError;
    
                // No cargamos anuncios de otros planes (premium, basico, gratis, free) en el Index
                // Solo anuncios Destacados tienen derecho a la sección Recién Agregado
                let ads = premiumAds || [];
    
                // ✅ Si la columna is_sold no existe, intentar sin el filtro
                if (premiumError && premiumError.code === '42703') {
                    console.warn('⚠️ Columna is_sold no existe. Mostrando todos los anuncios Destacados.');
                    const { data: adsWithoutFilter, error: error2 } = await supabase
                        .from('anuncios')
                        .select(`${COLUMNAS_TARJETA}, profiles(id, nombre_negocio, url_foto_perfil, nombre_completo)`)
                        .eq('activo', true)
                    .or('is_sold.is.null,is_sold.eq.false')
                        .in('featured_plan', ['destacado', 'top'])
                        .gt('featured_until', new Date().toISOString())
                        .order('created_at', { ascending: false }).order('id', { ascending: true })
                        .limit(20);
                    ads = adsWithoutFilter || [];
                    premiumError = error2;
                }
    
                if (premiumError) throw premiumError;
    
                console.log("SENSOR 3: Datos recibidos de Supabase:", ads);
    
                // DIAGNÓSTICO: Verificar atributos_clave en cada anuncio
                ads.forEach((ad, index) => {
                    console.log(`Anuncio ${index + 1} - ID: ${ad.id}, Título: ${ad.titulo}`);
                    console.log(`Atributos_clave:`, ad.atributos_clave);
                    console.log(`Categoría: ${ad.categoria}`);
                    console.log(`---`);
                });
    
                          // ✅ FALLBACK: si no hay destacados, mostrar los más recientes de cualquier plan
                if (!ads || ads.length === 0) {
                    console.log('Sin destacados: cargando anuncios recientes como respaldo...');
                    const { data: recentAds, error: recentError } = await supabase
                        .from('anuncios')
                        .select(`${COLUMNAS_TARJETA}, imagenes(url_imagen), profiles(id, nombre_negocio, url_foto_perfil, nombre_completo)`)
                        .eq('activo', true)
                    .or('is_sold.is.null,is_sold.eq.false')
                        .order('created_at', { ascending: false }).order('id', { ascending: true })
                        .limit(12);
    
                    if (recentError) {
                        console.error('Error cargando recientes:', recentError);
                        container.innerHTML = '<p class="no-ads-message">Aún no hay publicaciones. ¡Sé el primero en publicar!</p>';
                        return;
                    }
                    ads = recentAds || [];
    
                    if (ads.length === 0) {
                        container.innerHTML = '<p class="no-ads-message">Aún no hay publicaciones. ¡Sé el primero en publicar!</p>';
                        return;
                    }
                }
    
                container.innerHTML = renderHome(ads);
            }
            if (!container.querySelector('.elite-banner, .mc-card')) return;
            if (container.dataset.interactive) return;
            container.dataset.interactive = '1';
            const ratings = [...container.querySelectorAll('[data-rating-id]')];
            for (const id of new Set(ratings.map(el => el.dataset.ratingId).filter(Boolean))) {
                getSellerReviewStats(id).then(stats => {
                    for (const el of ratings.filter(node => node.dataset.ratingId === id)) {
                        el.textContent = stats.total_reviews > 0
                            ? '★ ' + Number(stats.average_rating).toFixed(1) + ' (' + stats.total_reviews + ')'
                            : 'Sin reseñas';
                    }
                }).catch(() => {});
            }
            observarImpresiones(container, 'home');

            // Destruir swipers anteriores
            const existingSwipers = window.activeSwipers || [];
            existingSwipers.forEach(swiper => swiper.destroy());
            window.activeSwipers = [];

            // Inicializar Swiper para cada tarjeta (carrusel individual de imágenes)
            document.querySelectorAll('.product-swiper').forEach(swiperEl => {
                const slides = swiperEl.querySelectorAll('.swiper-slide').length;
                // Solo inicializar si hay más de 1 slide (necesario para carrusel)
                if (slides > 1) {
                    const swiper = new Swiper(swiperEl, {
                        // CARRUSEL INDIVIDUAL: 1 imagen a la vez
                        slidesPerView: 1,
                        slidesPerGroup: 1,
                        spaceBetween: 0,
                        loop: false,
                        centeredSlides: false,
                        rewind: false,
                        watchOverflow: true,
                        effect: 'slide', // Efecto de deslizamiento
                        watchSlidesProgress: true,
                        // Habilitar swipe táctil para móviles
                        allowTouchMove: true,
                        touchRatio: 1,
                        touchAngle: 45,
                        grabCursor: true,
                        simulateTouch: true,
                        navigation: {
                            nextEl: swiperEl.querySelector('.swiper-button-next'),
                            prevEl: swiperEl.querySelector('.swiper-button-prev'),
                        },
                        pagination: {
                            el: swiperEl.querySelector('.swiper-pagination'),
                            clickable: true,
                            dynamicBullets: true,
                        },
                        speed: 400,
                        preloadImages: true,
                        updateOnImagesReady: true,
                        touchRatio: 1,
                        touchAngle: 45,
                        grabCursor: true,
                        simulateTouch: true,
                        resistanceRatio: 0.85,
                        allowTouchMove: true,
                        touchStartPreventDefault: false,
                        touchMoveStopPropagation: true,
                        preventClicks: false,
                        preventClicksPropagation: false,
                    });
                    window.activeSwipers.push(swiper);
                    
                    // Prevenir propagación de clicks en flechas del carrusel
                    const nextBtn = swiperEl.querySelector('.swiper-button-next');
                    const prevBtn = swiperEl.querySelector('.swiper-button-prev');
                    if (nextBtn) nextBtn.addEventListener('click', (e) => e.stopPropagation());
                    if (prevBtn) prevBtn.addEventListener('click', (e) => e.stopPropagation());
                }
            });
            console.log("SENSOR 6: Swipers inicializados.");

            // La primera fila ya no es carrusel, es grid estático
            // initializeFeaturedCarousel();

            // Inicializar carruseles de filas
            initializeRowCarousels();
            
            // ✅ Recalcular espacios vacíos al cambiar el tamaño de ventana
            let resizeTimeout;
            window.addEventListener('resize', () => {
                clearTimeout(resizeTimeout);
                resizeTimeout = setTimeout(() => {
                    // Actualizar Swiper
                    document.querySelectorAll('.row-carousel').forEach(el => {
                        if (el.swiper) el.swiper.update();
                    });
                }, 250);
            });

            // ✅ FASE 1: la tarjeta completa es clicable (delegación de eventos)
            if (container._cardPointerDownListener) {
                container.removeEventListener('pointerdown', container._cardPointerDownListener);
                container._cardPointerDownListener = null;
            }
            if (container._cardClickListener) {
                container.removeEventListener('click', container._cardClickListener);
                container._cardClickListener = null;
            }
            if (container._cardKeydownListener) {
                container.removeEventListener('keydown', container._cardKeydownListener);
                container._cardKeydownListener = null;
            }

            // Si el usuario arrastró el carrusel de la foto, el "click" que sigue no navega
            container._cardPointerDownListener = (e) => { container._puntoInicio = { x: e.clientX, y: e.clientY }; };
            container.addEventListener('pointerdown', container._cardPointerDownListener, true);

            container._cardClickListener = (e) => {
                const inicio = container._puntoInicio;
                if (inicio && Math.abs(e.clientX - inicio.x) + Math.abs(e.clientY - inicio.y) > 12) return;

                // El botón de me gusta funciona solo (no navega)
                const btnLike = e.target.closest('.like-btn, .like-button, .btn-like');
                if (btnLike) return;

                // Las flechas y la paginación del carrusel de la foto funcionan solas
                const carouselNav = e.target.closest('.swiper-button-next, .swiper-button-prev, .swiper-pagination');
                if (carouselNav) return;

                const tarjeta = e.target.closest('.mc-card');
                if (tarjeta && !tarjeta.classList.contains('card-sold')) {
                    window.location.href = tarjeta.dataset.url || urlDetalle(tarjeta.dataset.adId);
                }
            };
            container.addEventListener('click', container._cardClickListener, false);

            // Accesibilidad: Enter o Espacio sobre la tarjeta enfocada abre el detalle
            container._cardKeydownListener = (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                const tarjeta = e.target.closest('.mc-card');
                if (tarjeta && !tarjeta.classList.contains('card-sold')) {
                    e.preventDefault();
                    window.location.href = tarjeta.dataset.url || urlDetalle(tarjeta.dataset.adId);
                }
            };
            container.addEventListener('keydown', container._cardKeydownListener);

            // Inicializar likes en todas las tarjetas
            console.log('Inicializando likes en tarjetas del home...');
            try {
                initializeAllCardLikes();
                console.log('Likes inicializados correctamente en home');
            } catch (error) {
                console.error('Error inicializando likes en home:', error);
            }

            // === INICIALIZAR CARRUSELES DE FILAS ===
            // Opciones base para los carruseles de 4 columnas (Efecto asomado 1.2 en móvil)
            const createSwiperOptions = (slideCount) => {
                const minSlidesForLoop = 5;
                const shouldLoop = slideCount >= minSlidesForLoop;
                
                return {
                    slidesPerView: 2.2,
                    spaceBetween: 12,
                    loop: shouldLoop,
                    loopAdditionalSlides: shouldLoop ? 3 : 0,
                    watchOverflow: !shouldLoop,
                    breakpoints: {
                        640: { slidesPerView: 2.2, spaceBetween: 20 },
                        768: { slidesPerView: 3, spaceBetween: 20 },
                        1024: { slidesPerView: 4, spaceBetween: 25 },
                    }
                };
            };

            // Inicializar Vehículos
            if (document.querySelector('#row-carousel-vehiculos')) {
                const vehiculosSwiperEl = document.querySelector('#row-carousel-vehiculos');
                const vehiculosWrapper = vehiculosSwiperEl.closest('.carousel-row-wrapper');
                const vehiculosSlides = vehiculosSwiperEl.querySelectorAll('.swiper-slide').length;
                new Swiper('#row-carousel-vehiculos', {
                    ...createSwiperOptions(vehiculosSlides),
                    navigation: {
                        nextEl: vehiculosWrapper.querySelector('.row-nav-next'),
                        prevEl: vehiculosWrapper.querySelector('.row-nav-prev'),
                    }
                });
            }

            // Inicializar Bienes Raíces
            if (document.querySelector('#row-carousel-inmuebles')) {
                const inmueblesSwiperEl = document.querySelector('#row-carousel-inmuebles');
                const inmueblesWrapper = inmueblesSwiperEl.closest('.carousel-row-wrapper');
                const inmueblesSlides = inmueblesSwiperEl.querySelectorAll('.swiper-slide').length;
                new Swiper('#row-carousel-inmuebles', {
                    ...createSwiperOptions(inmueblesSlides),
                    navigation: {
                        nextEl: inmueblesWrapper.querySelector('.row-nav-next'),
                        prevEl: inmueblesWrapper.querySelector('.row-nav-prev'),
                    }
                });
            }

            // Inicializar Selección Premium
            if (document.querySelector('#row-carousel-premium')) {
                const premiumSwiperEl = document.querySelector('#row-carousel-premium');
                const premiumWrapper = premiumSwiperEl.closest('.carousel-row-wrapper');
                const premiumSlides = premiumSwiperEl.querySelectorAll('.swiper-slide').length;
                new Swiper('#row-carousel-premium', {
                    ...createSwiperOptions(premiumSlides),
                    navigation: {
                        nextEl: premiumWrapper.querySelector('.row-nav-next'),
                        prevEl: premiumWrapper.querySelector('.row-nav-prev'),
                    }
                });
            }

            // ✅ INICIALIZAR SLIDER DE BANNERS DE ELITE
            initializeEliteSlider();

        } catch (e) {
            console.error("FALLO CRÍTICO DURANTE LA CARGA:", e);
            if(container && !container.children.length) container.innerHTML = `<p>Ocurrió un error al cargar los anuncios. Detalles: ${esc(e.message)}</p>`;
        }
    }

    // Ejecutar la carga
    loadFeaturedAds();
}

// ✅ generateAttributesHTML importada desde utils-attributes.js

// =====================================================
// HERO CARRUSEL WEB (2 láminas, paridad con la APK)
// Crossfade CSS + timer de ~6s por lámina, loop infinito,
// título sincronizado con la foto (swap de innerHTML).
// SOLO aplica en el estado "sin avisos activos": cuando
// hero-ads.js trae publicidad, loadFeaturedAds() agrega la
// clase 'has-paid-ad' al hero y el carrusel se detiene
// (los avisos reemplazan ambas láminas).
// =====================================================
function initializeHeroCarousel() {
    const hero = document.querySelector('.hero-search.hero-full');
    if (!hero) return;

    const fondos = hero.querySelectorAll('.hero-fondo-carrusel .hero-fondo');
    const titulo = document.getElementById('hero-titulo');
    if (fondos.length < 2) return;

    // constante local, no requiere esc()
    const titulos = [
        'La plataforma que reúne <span class="highlight-text">muchos mercados</span>',
        'Esto ya se vende cerca de ti'
    ];

    let lamina = 0;
    let timerId = null;

    const detener = () => {
        if (timerId) { clearInterval(timerId); timerId = null; }
    };
    const mostrarLamina = (i) => {
        fondos.forEach((img, idx) => img.classList.toggle('is-activa', idx === i));
        if (titulo) titulo.innerHTML = titulos[i % titulos.length];
    };
    const tick = () => {
        // Con publicidad del hero activa, los avisos mandan: detener el carrusel.
        if (hero.classList.contains('has-paid-ad')) { detener(); return; }
        lamina = (lamina + 1) % fondos.length;
        mostrarLamina(lamina);
    };

    // Si la publicidad ya tomó el hero, no iniciar nunca.
    if (!hero.classList.contains('has-paid-ad')) {
        timerId = setInterval(tick, 6000);
    }

    // El estado puede cambiar al cargar (hero-ads.js con avisos activos):
    // observar la clase del hero para cancelar el timer en cuanto ocurra.
    new MutationObserver(() => {
        if (hero.classList.contains('has-paid-ad')) detener();
    }).observe(hero, { attributes: true, attributeFilter: ['class'] });
}

// CARRUSEL LEGACY por categoría (imagen única, FASE 1-D): desactivado.
// Ya no se llama desde initializeHomePage(); el código queda como función
// no referenciada para no alterar el historial del archivo.
function initializeHeroCarouselLegacy() {
    const heroSlidesContainer = document.getElementById('hero-slides');
    if (!heroSlidesContainer) {
        console.warn('Contenedor de slides del hero no encontrado');
        return;
    }

    // Imágenes por defecto para la página principal (todas las categorías)
    const defaultImages = [
        {
            src: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=1200&h=600&fit=crop',
            alt: 'Casa moderna con jardín',
            title: 'Bienes Raíces'
        },
        {
            src: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=1200&h=600&fit=crop',
            alt: 'Auto deportivo rojo',
            title: 'Vehículos'
        },
        {
            src: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=1200&h=600&fit=crop',
            alt: 'Laptop y dispositivos tecnológicos',
            title: 'Electrónica'
        }
    ];

    // Función para cargar imágenes según la categoría
    function loadCategoryImages(category = 'all') {
        let images = [];

        switch(category) {
            case 'Bienes Raíces':
            case 'Inmuebles':
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=1200&h=600&fit=crop',
                        alt: 'Casa moderna con jardín',
                        title: 'Casas Modernas'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=1200&h=600&fit=crop',
                        alt: 'Apartamento con vista a la ciudad',
                        title: 'Apartamentos'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=1200&h=600&fit=crop',
                        alt: 'Terreno amplio',
                        title: 'Terrenos'
                    }
                ];
                break;

            case 'Vehículos':
            case 'Autos':
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=1200&h=600&fit=crop',
                        alt: 'Auto deportivo rojo',
                        title: 'Autos Deportivos'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=1200&h=600&fit=crop',
                        alt: 'Camioneta familiar',
                        title: 'Camionetas'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=1200&h=600&fit=crop',
                        alt: 'Motocicleta deportiva',
                        title: 'Motocicletas'
                    }
                ];
                break;

            case 'Electrónica':
            case 'Tecnología':
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=1200&h=600&fit=crop',
                        alt: 'Laptop y dispositivos tecnológicos',
                        title: 'Laptops'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=1200&h=600&fit=crop',
                        alt: 'Smartphone moderno',
                        title: 'Smartphones'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1473968512647-3e447244af8f?w=1200&h=600&fit=crop',
                        alt: 'Drone volando',
                        title: 'Drones'
                    }
                ];
                break;

            default:
                images = defaultImages;
        }

        // Generar HTML de los slides (images son literales de este archivo: constante local, no requiere esc())
        const slidesHTML = images.map(image => `
            <div class="swiper-slide">
                <img src="${image.src}" alt="${image.alt}" loading="lazy">
                <div class="slide-overlay">
                    <h2 class="slide-title">${image.title}</h2>
                </div>
            </div>
        `).join('');

        heroSlidesContainer.innerHTML = slidesHTML;

        // Inicializar o reinicializar Swiper
        initializeHeroSwiper();
    }

    // Función para inicializar Swiper del hero
    function initializeHeroSwiper() {
        // Destruir instancia anterior si existe
        if (window.heroSwiper) {
            window.heroSwiper.destroy();
        }

              window.heroSwiper = new Swiper('.hero-swiper', {
            loop: true,
            autoplay: {
                delay: 4000,
                disableOnInteraction: false,
            },
            pagination: {
                el: '.swiper-pagination',
                clickable: true,
            },
            navigation: {
                nextEl: '.swiper-button-next',
                prevEl: '.swiper-button-prev',
            },
            effect: 'fade',
            fadeEffect: {
                crossFade: true
            }
        });
    }

    // Detectar categoría de la URL o usar por defecto
    const urlParams = new URLSearchParams(window.location.search);
    const categoryParam = urlParams.get('category') || 'all';

    loadCategoryImages(categoryParam);

    // Exponer función global para cambiar imágenes dinámicamente
    window.updateHeroCarousel = loadCategoryImages;

// Ejecutar solo si estamos en el index
document.addEventListener('DOMContentLoaded', () => {
  if (document.body.id === 'index-page') {
    document.querySelectorAll('.hero-swiper').forEach(swiperEl => {
      swiperEl.addEventListener('click', e => {
        e.stopPropagation();
      });
    });
  }
});
}

// Función para inicializar el carrusel de tarjetas TOP/Destacado
function initializeFeaturedCarousel() {
    const featuredSwiper = document.querySelector('.featured-swiper');
    if (!featuredSwiper) return;
    
    const swiperInstance = new Swiper('.featured-swiper', {
        slidesPerView: 'auto',
        slidesPerGroup: 1,
        spaceBetween: 12,
        loop: false,
        navigation: {
            nextEl: '.featured-next',
            prevEl: '.featured-prev',
        },
        pagination: {
            el: '.featured-pagination',
            clickable: true,
        },
        breakpoints: {
            0: {
                slidesPerView: 1,
                slidesPerGroup: 1,
                spaceBetween: 16,
            },
            900: {
                slidesPerView: 2,
                slidesPerGroup: 2,
                spaceBetween: 24,
            }
        },
        on: {
            init: function() {
                updateArrowsVisibility(this);
            },
            slideChange: function() {
                updateArrowsVisibility(this);
            }
        }
    });
    
    function updateArrowsVisibility(swiper) {
        const prevBtn = document.querySelector('.featured-prev');
        const nextBtn = document.querySelector('.featured-next');
        
        // Si todas las slides caben en la vista, ocultar ambas flechas
        const totalSlides = swiper.slides.length;
        const slidesPerView = swiper.params.slidesPerView;
        
        if (totalSlides <= slidesPerView) {
            if (prevBtn) prevBtn.style.display = 'none';
            if (nextBtn) nextBtn.style.display = 'none';
            return;
        }
        
        if (prevBtn) {
            if (swiper.isBeginning) {
                prevBtn.style.display = 'none';
            } else {
                prevBtn.style.display = 'flex';
            }
        }
        
        if (nextBtn) {
            if (swiper.isEnd) {
                nextBtn.style.display = 'none';
            } else {
                nextBtn.style.display = 'flex';
            }
        }
    }
    
    console.log("Carrusel de tarjetas TOP/Destacado inicializado");
}

// Función para inicializar los carruseles de filas de tarjetas
function initializeRowCarousels() {
    // Inicializar carruseles de 3 columnas
    document.querySelectorAll('.row-3-swiper').forEach((swiperEl, index) => {
        const wrapper = swiperEl.closest('.carousel-row-wrapper');
        const prevBtn = wrapper?.querySelector('.row-nav-prev');
        const nextBtn = wrapper?.querySelector('.row-nav-next');
        
        const swiperInstance = new Swiper(swiperEl, {
            // ✅ CARRUSEL FINITO CON AUTO
            loop: false,
            slidesPerView: 'auto',
            slidesPerGroup: 1,
            spaceBetween: 12,
            navigation: {
                nextEl: nextBtn,
                prevEl: prevBtn,
            },
            breakpoints: {
                0: {
                    slidesPerView: 1,
                    spaceBetween: 12,
                },
                768: {
                    slidesPerView: 2,
                    spaceBetween: 12,
                },
                1024: {
                    slidesPerView: 3,
                    spaceBetween: 12,
                }
            }
        });
    });
    
    // Inicializar carruseles de 4 columnas
    document.querySelectorAll('.row-4-swiper').forEach((swiperEl, index) => {
        // Los carruseles con ID ya se inicializan más abajo (crear opciones por ID)
        if (swiperEl.id && swiperEl.id.startsWith('row-carousel-')) return;
        const wrapper = swiperEl.closest('.carousel-row-wrapper');
        const prevBtn = wrapper?.querySelector('.row-nav-prev');
        const nextBtn = wrapper?.querySelector('.row-nav-next');
        
        // Crear contenedor de paginación si no existe
        let paginationEl = wrapper?.querySelector('.swiper-pagination');
        if (!paginationEl && wrapper) {
            paginationEl = document.createElement('div');
            paginationEl.className = 'swiper-pagination row-carousel-pagination';
            wrapper.appendChild(paginationEl);
        }
        
        const swiperInstance = new Swiper(swiperEl, {
            // ✅ CARRUSEL FINITO - Sin loop, muestra todos los slides
            slidesPerView: 'auto',
            slidesPerGroup: 1,
            spaceBetween: 12,
            loop: false,
            centeredSlides: false,
            watchOverflow: true,
            navigation: {
                nextEl: nextBtn,
                prevEl: prevBtn,
            },
            pagination: {
                el: paginationEl,
                clickable: true,
                dynamicBullets: false,
            },
            breakpoints: {
                480: {
                    slidesPerView: 1,
                    spaceBetween: 12
                },
                768: {
                    slidesPerView: 2,
                    spaceBetween: 12
                },
                1024: {
                    slidesPerView: 3,
                    spaceBetween: 20
                },
                1400: {
                    slidesPerView: 4,
                    spaceBetween: 25
                }
            }
        });
    });
    
    console.log("Carruseles de filas de tarjetas inicializados");
}

// =====================================================
// === SLIDER DE BANNERS DE ELITE ===
// Rotación automática con transiciones de fundido
// Soporte para video e imágenes
// =====================================================
function initializeEliteSlider() {
    const sliderWrapper = document.getElementById('elite-slider');
    if (!sliderWrapper) {
        console.log('No hay slider de elite en esta página');
        return;
    }

    const slides = sliderWrapper.querySelectorAll('.elite-banner-slide');
    const progressBars = sliderWrapper.querySelectorAll('.elite-progress-bar');
    const prevBtn = sliderWrapper.querySelector('.elite-slider-nav.prev');
    const nextBtn = sliderWrapper.querySelector('.elite-slider-nav.next');
    
    if (slides.length <= 1) {
        console.log('Solo hay un slide, no se necesita rotación');
        // Asegurar que el video se reproduzca si es el único slide
        const video = slides[0]?.querySelector('.elite-video-bg');
        if (video) {
            video.play().catch(e => console.log('Autoplay de video bloqueado:', e));
        }
        return;
    }

    let currentSlide = 0;
    let autoPlayInterval = null;
    let isPaused = false;
    const SLIDE_DURATION = 6000; // 6 segundos es el punto dulce entre leer y aburrirse
    const TRANSITION_SPEED = 800; // Hace que el cambio sea "sedoso"

    // === FUNCIÓN PARA MANEJAR VIDEOS ===
    function handleVideoPlayback(slideIndex, play) {
        const slide = slides[slideIndex];
        if (!slide) return;
        
        const video = slide.querySelector('.elite-video-bg');
        if (video) {
            if (play) {
                video.currentTime = 0; // Reiniciar video
                video.play().catch(e => console.log('Autoplay de video bloqueado:', e));
            } else {
                video.pause();
            }
        }
    }

    // Función para ir a un slide específico
    function goToSlide(index) {
        // Pausar video del slide actual
        handleVideoPlayback(currentSlide, false);
        
        // Remover clase active del slide actual
        slides[currentSlide].classList.remove('active');
        if (progressBars[currentSlide]) {
            progressBars[currentSlide].classList.remove('active');
            progressBars[currentSlide].classList.add('completed');
            // Resetear la animación
            const fill = progressBars[currentSlide].querySelector('.progress-fill');
            if (fill) fill.style.width = '0%';
        }

        // Calcular nuevo índice
        currentSlide = index;
        if (currentSlide >= slides.length) currentSlide = 0;
        if (currentSlide < 0) currentSlide = slides.length - 1;

        // Añadir clase active al nuevo slide
        slides[currentSlide].classList.add('active');
        if (progressBars[currentSlide]) {
            progressBars[currentSlide].classList.remove('completed');
            progressBars[currentSlide].classList.add('active');
        }
        
        // Reproducir video del nuevo slide
        handleVideoPlayback(currentSlide, true);

        console.log(`Slider Elite: Mostrando slide ${currentSlide + 1} de ${slides.length}`);
    }

    // Función para avanzar al siguiente slide
    function nextSlide() {
        goToSlide(currentSlide + 1);
    }

    // Función para retroceder al slide anterior
    function prevSlide() {
        goToSlide(currentSlide - 1);
    }

    // Iniciar reproducción automática
    function startAutoPlay() {
        if (autoPlayInterval) clearInterval(autoPlayInterval);
        
        // Activar el primer progress bar
        if (progressBars[currentSlide]) {
            progressBars[currentSlide].classList.add('active');
        }
        
        // Reproducir video del slide actual
        handleVideoPlayback(currentSlide, true);

        autoPlayInterval = setInterval(() => {
            if (!isPaused) {
                nextSlide();
            }
        }, SLIDE_DURATION);
    }

    // Pausar/reanudar al hacer hover
    sliderWrapper.addEventListener('mouseenter', () => {
        isPaused = true;
        // Pausar animación de progress bar
        progressBars.forEach(bar => {
            const fill = bar.querySelector('.progress-fill');
            if (fill) fill.style.animationPlayState = 'paused';
        });
        // Pausar video actual
        handleVideoPlayback(currentSlide, false);
    });

    sliderWrapper.addEventListener('mouseleave', () => {
        isPaused = false;
        // Reanudar animación de progress bar
        progressBars.forEach(bar => {
            const fill = bar.querySelector('.progress-fill');
            if (fill) fill.style.animationPlayState = 'running';
        });
        // Reanudar video actual
        handleVideoPlayback(currentSlide, true);
    });

    // Navegación con flechas
    if (prevBtn) {
        prevBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            prevSlide();
            startAutoPlay(); // Reiniciar el timer
        });
    }

    if (nextBtn) {
        nextBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            nextSlide();
            startAutoPlay(); // Reiniciar el timer
        });
    }

    // Navegación con indicadores de progreso
    progressBars.forEach((bar, index) => {
        bar.addEventListener('click', (e) => {
            e.stopPropagation();
            goToSlide(index);
            startAutoPlay(); // Reiniciar el timer
        });
    });

    // Soporte para swipe táctil
    let touchStartX = 0;
    let touchEndX = 0;

    sliderWrapper.addEventListener('touchstart', (e) => {
        touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });

    sliderWrapper.addEventListener('touchend', (e) => {
        touchEndX = e.changedTouches[0].screenX;
        handleSwipe();
    }, { passive: true });

    function handleSwipe() {
        const swipeThreshold = 50;
        const diff = touchStartX - touchEndX;

        if (Math.abs(diff) > swipeThreshold) {
            if (diff > 0) {
                nextSlide(); // Swipe izquierda
            } else {
                prevSlide(); // Swipe derecha
            }
            startAutoPlay();
        }
    }

    // Navegación con teclado
    document.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') {
            prevSlide();
            startAutoPlay();
        } else if (e.key === 'ArrowRight') {
            nextSlide();
            startAutoPlay();
        }
    });

    // Iniciar reproducción automática
    startAutoPlay();
    console.log(`Slider de Elite inicializado con ${slides.length} slides`);
}

// Función para actualizar el carrusel cuando se cambia de categoría
export function updateHeroForCategory(categoryName) {
    if (window.updateHeroCarousel) {
        window.updateHeroCarousel(categoryName);
    }
}

/**
 * Mueve el carrusel SIN loop - tope con pared
 * @param {string} direction - 'next' o 'prev'
 * @param {string} trackId - ID del contenedor de las tarjetas
 */
export function navigateCarousel(direction, trackId) {
    const track = document.getElementById(trackId);
    if (!track) {
        console.warn(`No se encontró el elemento con ID: ${trackId}`);
        return;
    }
    
    // Calcula cuánto deslizar (el ancho visible del contenedor)
    const scrollAmount = track.clientWidth; 
    
    if (direction === 'next') {
        // Solo avanza. Si topa al final, la función scrollBy simplemente se detiene.
        // ¡Se acabó el efecto de volver a empezar!
        track.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    } else {
        // Solo retrocede. Si topa al inicio, se queda ahí.
        track.scrollBy({ left: -scrollAmount, behavior: 'smooth' });
    }
}

// Hacer la función disponible globalmente para uso en onclick
export function initCarouselNavigation() {
    // Asignar la función al objeto window para uso global
    window.navigateCarousel = navigateCarousel;
    console.log('Navegación de carrusel inicializada');
}
