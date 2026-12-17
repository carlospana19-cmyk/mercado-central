import { supabase } from './supabase-client.js';
import { generateAttributesHTML, UIComponents, cleanLocationString } from './UIComponents.js';
import { DEFAULT_CATEGORIES } from './config-categories.js';
import { generateLikeButtonHTML, initializeAllCardLikes, setupLikesObserver } from './likes-logic.js';
import { urlDetalle, precioTexto, badgeDe, inicialDe, esc, COLUMNAS_TARJETA, destacadoVigente, planVigente } from './utilidades-ui.js';
import { tarjetaAnuncioHTML } from './tarjeta-anuncio.js';
import { observarImpresiones } from './impresiones.js';
import { renderResultCards } from './results-renderer.js';
import { fetchVisualPage } from './visual-search-data.js';


// --- CARRUSEL DE CATEGORÍA ---
function initializeCategoryHero() {
    const categorySlidesContainer = document.getElementById('category-slides');
    const categoryTitleEl = document.getElementById('category-title');
    const categorySubtitleEl = document.getElementById('category-subtitle');
    const sectionTitleEl = document.getElementById('section-page-title');

        // Obtener parámetros de la URL (ANTES del return: el título funciona sin carrusel)
    const params = new URLSearchParams(window.location.search);
    const categoryParam = params.get('category') || 'all';
    const searchQuery = params.get('q') || '';
    const visualMode = params.get('visual') === '1';
    const visualIdentity = [params.get('visual_brand'), params.get('visual_model')]
        .filter(Boolean).join(' ');

    // Título dinámico aunque el hero ya no exista (Fase 2)
    if (sectionTitleEl) {
        if (visualMode && visualIdentity) {
            sectionTitleEl.textContent = `Búsqueda por foto: ${visualIdentity}`;
        } else if (visualMode) {
            sectionTitleEl.textContent = `Opciones por foto: ${params.get('visual_type') || searchQuery}`;
        } else if (searchQuery) {
            sectionTitleEl.textContent = `Resultados para "${searchQuery}"`;
        } else if (categoryParam !== 'all') {
            const categoryNames = {
                'Bienes Raíces': 'Bienes Raíces', 'Vehículos': 'Vehículos',
                'Electrónica': 'Electrónica', 'Hogar y Muebles': 'Hogar y Muebles',
                'Moda y Belleza': 'Moda y Belleza', 'Servicios': 'Servicios',
                'Empleos y Servicios': 'Empleos y Servicios', 'Mascotas': 'Mascotas',
                'Negocios': 'Negocios', 'Comunidad': 'Comunidad'
            };
            sectionTitleEl.textContent = categoryNames[categoryParam] || 'Resultados de Búsqueda';
        } else {
            sectionTitleEl.textContent = 'Todos los anuncios';
        }
    }

    if (!categorySlidesContainer) return;

    // Configurar título y subtítulo según la categoría
    let categoryTitle = 'Resultados de Búsqueda';
    let categorySubtitle = 'Encuentra lo que buscas en nuestra plataforma';

    if (visualMode && visualIdentity) {
        categoryTitle = `Búsqueda por foto: ${visualIdentity}`;
        categorySubtitle = 'Resultados basados en los atributos del catálogo';
    } else if (visualMode) {
        categoryTitle = `Opciones por foto: ${params.get('visual_type') || searchQuery}`;
        categorySubtitle = 'Opciones relacionadas con lo que se reconoce en la foto';
    } else if (searchQuery) {
        categoryTitle = `Resultados para "${searchQuery}"`;
        categorySubtitle = `Anuncios relacionados con tu búsqueda`;
    } else if (categoryParam !== 'all') {
        const categoryNames = {
            'Bienes Raíces': 'Bienes Raíces',
            'Vehículos': 'Vehículos',
            'Electrónica': 'Electrónica',
            'Hogar y Muebles': 'Hogar y Muebles',
            'Moda y Belleza': 'Moda y Belleza',
            'Servicios': 'Servicios',
            'Empleos y Servicios': 'Empleos y Servicios',
            'Mascotas': 'Mascotas',
            'Negocios': 'Negocios',
            'Comunidad': 'Comunidad'
        };
        categoryTitle = categoryNames[categoryParam] || 'Resultados de Búsqueda';
        categorySubtitle = `Explora nuestra selección de ${categoryTitle.toLowerCase()}`;
    }

    if (categoryTitleEl) categoryTitleEl.textContent = categoryTitle;
    if (categorySubtitleEl) categorySubtitleEl.textContent = categorySubtitle;
    if (sectionTitleEl) sectionTitleEl.textContent = categoryTitle;

    // Cargar imágenes según la categoría
    loadCategoryImages(categoryParam);

    function loadCategoryImages(category = 'all') {
        // constante local, no requiere esc(): todos los src/alt/title son literales de este archivo
        let images = [];

        switch(category) {
            case 'Bienes Raíces':
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=1200&h=600&fit=crop',
                        alt: 'Casa moderna con jardín',
                        title: 'Casas y Apartamentos'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=1200&h=600&fit=crop',
                        alt: 'Apartamento con vista a la ciudad',
                        title: 'Propiedades Urbanas'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=1200&h=600&fit=crop',
                        alt: 'Terreno amplio',
                        title: 'Terrenos Disponibles'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1449844908441-8829872d2607?w=1200&h=600&fit=crop',
                        alt: 'Casa de lujo',
                        title: 'Propiedades de Lujo'
                    }
                ];
                break;

            case 'Vehículos':
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=1200&h=600&fit=crop',
                        alt: 'Auto deportivo rojo',
                        title: 'Autos Deportivos'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=1200&h=600&fit=crop',
                        alt: 'Camioneta familiar',
                        title: 'Camionetas y SUVs'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=1200&h=600&fit=crop',
                        alt: 'Motocicleta deportiva',
                        title: 'Motocicletas'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1449824913935-59a10b8d2000?w=1200&h=600&fit=crop',
                        alt: 'Auto clásico',
                        title: 'Autos Clásicos'
                    }
                ];
                break;

            case 'Electrónica':
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=1200&h=600&fit=crop',
                        alt: 'Laptop y dispositivos tecnológicos',
                        title: 'Computadoras'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=1200&h=600&fit=crop',
                        alt: 'Smartphone moderno',
                        title: 'Teléfonos Móviles'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1473968512647-3e447244af8f?w=1200&h=600&fit=crop',
                        alt: 'Drone volando',
                        title: 'Drones y Gadgets'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1468495244123-6c6c332eeece?w=1200&h=600&fit=crop',
                        alt: 'Consola de videojuegos',
                        title: 'Videojuegos'
                    }
                ];
                break;

            case 'Hogar y Muebles':
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=1200&h=600&fit=crop',
                        alt: 'Sala moderna',
                        title: 'Muebles para el Hogar'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=1200&h=600&fit=crop',
                        alt: 'Cocina equipada',
                        title: 'Electrodomésticos'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=1200&h=600&fit=crop',
                        alt: 'Decoración del hogar',
                        title: 'Decoración'
                    }
                ];
                break;

            case 'Moda y Belleza':
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1445205170230-053b83016050?w=1200&h=600&fit=crop',
                        alt: 'Ropa moderna',
                        title: 'Ropa y Accesorios'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=1200&h=600&fit=crop',
                        alt: 'Productos de belleza',
                        title: 'Belleza y Cuidado'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=1200&h=600&fit=crop',
                        alt: 'Zapatos elegantes',
                        title: 'Calzado'
                    }
                ];
                break;

            default:
                images = [
                    {
                        src: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=1200&h=600&fit=crop',
                        alt: 'Productos diversos',
                        title: 'Todos los Productos'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1472851294608-062f824d29cc?w=1200&h=600&fit=crop',
                        alt: 'Servicios profesionales',
                        title: 'Servicios Disponibles'
                    },
                    {
                        src: 'https://images.unsplash.com/photo-1522204523234-8729aa6e3d5f?w=1200&h=600&fit=crop',
                        alt: 'Empleos y oportunidades',
                        title: 'Empleos'
                    }
                ];
        }

        // Generar HTML de los slides
        const slidesHTML = images.map(image => `
            <div class="swiper-slide">
                <img src="${image.src}" alt="${image.alt}" loading="lazy">
                <div class="slide-overlay">
                    <h2 class="slide-title">${image.title}</h2>
                </div>
            </div>
        `).join('');

        categorySlidesContainer.innerHTML = slidesHTML;

        // Inicializar Swiper
        initializeCategorySwiper();
    }

    function initializeCategorySwiper() {
        if (window.categorySwiper) {
            window.categorySwiper.destroy();
        }

        window.categorySwiper = new Swiper('.category-swiper', {
            loop: true,
            autoplay: {
                delay: 4000,
                disableOnInteraction: false,
            },
            pagination: {
                el: '.swiper-pagination',
                clickable: true,
            },
            effect: 'fade',
            fadeEffect: {
                crossFade: true
            }
        });
    }
}

// --- PAGINACIÓN ---
const RESULTS_PER_PAGE = 12; // Número de resultados por página
let currentPage = 1; // Página actual
let visualPageCursors = [null];
let resultsRequestGeneration = 0;

function resultsRequestSignature() {
    return JSON.stringify([
        window.location.search,
        Array.from(document.querySelectorAll('input[name="subcategory"]:checked')).map(cb => cb.value),
        document.getElementById('price-min').value,
        document.getElementById('price-max').value,
        document.getElementById('sort-select')?.value || 'recent'
    ]);
}

function resetVisualPagination() {
    currentPage = 1;
    visualPageCursors = [null];
}

// --- FUNCIÓN PRINCIPAL DE CARGA Y FILTRADO ---
async function loadAndFilterResults() {
    const requestGeneration = ++resultsRequestGeneration;
    const requestPage = currentPage;
    const requestSignature = resultsRequestSignature();
    const isCurrentRequest = () => requestGeneration === resultsRequestGeneration
        && requestPage === currentPage
        && requestSignature === resultsRequestSignature();
    const params = new URLSearchParams(window.location.search);
    const query = params.get('q')?.toLowerCase() || '';
    const mainCategory = params.get('category') || 'all';
    const location = params.get('location')?.toLowerCase() || '';

    const selectedCategories = Array.from(document.querySelectorAll('input[name="subcategory"]:checked')).map(cb => cb.value);
    const priceMin = document.getElementById('price-min').value;
    const priceMax = document.getElementById('price-max').value;
    const visualMode = params.get('visual') === '1';

    let products;
    let visualTotalCount = 0;
    let visualHasNext = false;
    let visualNextCursor = null;
    if (visualMode) {
        const canonicalCategories = DEFAULT_CATEGORIES
            .filter(category => category.parent_id === null)
            .map(category => category.nombre);
        const visualCategory = canonicalCategories.includes(params.get('visual_category'))
            ? params.get('visual_category')
            : 'all';
        const searchOptions = {
            category: mainCategory !== 'all'
                ? mainCategory
                : selectedCategories.length
                    ? 'all'
                    : visualCategory,
            location,
            selectedCategories,
            priceMin,
            priceMax,
            brand: params.get('visual_brand')?.slice(0, 80) || '',
            model: params.get('visual_model')?.slice(0, 80) || '',
            type: params.get('visual_type')?.slice(0, 80) || '',
            confidence: params.get('visual_confidence') || 'baja'
        };
        try {
            const cursor = visualPageCursors[requestPage - 1];
            if (requestPage > 1 && !cursor) {
                throw new Error('Falta el cursor de la página de búsqueda visual.');
            }
            const page = await fetchVisualPage({
                supabase,
                options: searchOptions,
                cursor,
                pageSize: RESULTS_PER_PAGE,
                sortMode: document.getElementById('sort-select')?.value || 'recent',
                confidence: searchOptions.confidence
            });
            if (!isCurrentRequest()) return;
            products = page.ads;
            visualTotalCount = page.totalCount;
            visualHasNext = page.hasNext;
            visualNextCursor = page.nextCursor;

            if (!products.length && requestPage > 1) {
                resetVisualPagination();
                return await loadAndFilterResults();
            }
        } catch (error) {
            if (!isCurrentRequest()) return;
            console.error('Error al recuperar anuncios para la búsqueda por foto:', error);
            displayError('Hubo un error al buscar anuncios. Inténtalo de nuevo.');
            return;
        }
    } else {
        let queryBuilder = supabase
          .from('anuncios')
          .select(`${COLUMNAS_TARJETA}, imagenes(url_imagen), profiles(nombre_negocio, nombre_completo, url_foto_perfil)`, { count: 'exact' })
          .eq('activo', true)
          .order('fecha_publicacion', { ascending: false });

        if (query) queryBuilder = queryBuilder.or(`titulo.ilike.%${query}%,descripcion.ilike.%${query}%,categoria.ilike.%${query}%,provincia.ilike.%${query}%,distrito.ilike.%${query}%`);
        if (location) queryBuilder = queryBuilder.ilike('ubicacion', `%${location}%`);

        if (mainCategory !== 'all') {
          queryBuilder = queryBuilder.eq('categoria', mainCategory);
          if (selectedCategories.length > 0) {
            queryBuilder = queryBuilder.in('subcategoria', selectedCategories);
          }
        } else if (selectedCategories.length > 0) {
          queryBuilder = queryBuilder.in('categoria', selectedCategories);
        }

        if (priceMin) queryBuilder = queryBuilder.gte('precio', priceMin);
        if (priceMax) queryBuilder = queryBuilder.lte('precio', priceMax);
        queryBuilder = queryBuilder.limit(200);

        const { data, error } = await queryBuilder;
        if (!isCurrentRequest()) return;
        products = data || [];
        if (error) {
            console.error("Error al obtener los anuncios:", error, "Query:", queryBuilder.url);
            displayError("Hubo un error al cargar los anuncios.");
            return;
        }
    }

    // === ORDENAMIENTO DE JERARQUÍA ANTIBALAS ===
    if (!visualMode) products.sort((a, b) => {
        // Orden NUMÉRICO por plan_priority (desc). Nunca alfabético por featured_plan.
        // Respaldo solo para filas sin plan_priority (anuncios antiguos): se deriva del plan.
        const PRIORIDAD_POR_PLAN = { premium: 4, destacado: 3, top: 3, basico: 2 };
        const getPlanWeight = (ad) => {
            // featured_until decide: sin vigencia = gratis, sin importar plan_priority/featured_plan
            if (!destacadoVigente(ad)) return 1; // 1 = gratis
            const n = Number(ad.plan_priority);
            if (Number.isFinite(n) && n > 0) return n;
            return PRIORIDAD_POR_PLAN[planVigente(ad)] || 1;
        };
        
        const weightA = getPlanWeight(a);
        const weightB = getPlanWeight(b);
        
        // 1. Priorizar por peso comercial
        if (weightA !== weightB) {
            return weightB - weightA;
        }

        // 2. Desempate por fecha más reciente
        const dateA = new Date(a.created_at || a.fecha_publicacion || 0);
        const dateB = new Date(b.created_at || b.fecha_publicacion || 0);
        return dateB - dateA;
    });

    // === ORDENAMIENTO POR DROPDOWN (Fase 2) ===
    const sortMode = document.getElementById('sort-select')?.value || 'recent';
    if (!visualMode && sortMode === 'price-asc') {
        products.sort((a, b) => (a.precio || 0) - (b.precio || 0));
    } else if (!visualMode && sortMode === 'price-desc') {
        products.sort((a, b) => (b.precio || 0) - (a.precio || 0));
    }
    // 'recent' conserva el orden jerárquico (planes → fecha) ya aplicado arriba
    let subcategoriesWithCounts = [];
    if (mainCategory !== 'all') {
        // When a specific category is selected, show its subcategories
        const parentCategory = DEFAULT_CATEGORIES.find(cat => cat.nombre === mainCategory && cat.parent_id === null);
        if (parentCategory) {
            const subcats = DEFAULT_CATEGORIES.filter(cat => cat.parent_id === parentCategory.id);
            if (subcats && subcats.length > 0) {
                // Get counts for each subcategory
                const countsPromises = subcats.map(async (subcat) => {
                    const { count } = await supabase
                        .from('anuncios')
                        .select('id', { count: 'exact', head: true })
                        .eq('activo', true)
                        .eq('categoria', mainCategory)
                        .eq('subcategoria', subcat.nombre);
                    return { nombre: subcat.nombre, count: count || 0 };
                });
                subcategoriesWithCounts = await Promise.all(countsPromises);
            }
        }
    } else {
        // When showing all results, show main categories for filtering
        const mainCategories = DEFAULT_CATEGORIES.filter(cat => cat.parent_id === null);
        const countsPromises = mainCategories.map(async (cat) => {
            const { count } = await supabase
                .from('anuncios')
                .select('id', { count: 'exact', head: true })
                .eq('activo', true)
                .eq('categoria', cat.nombre);
            return { nombre: cat.nombre, count: count || 0 };
        });
        subcategoriesWithCounts = await Promise.all(countsPromises);
    }

    if (!isCurrentRequest()) return;
    if (visualMode) {
        visualPageCursors.length = requestPage + (visualHasNext ? 1 : 0);
        if (visualHasNext) visualPageCursors[requestPage] = visualNextCursor;
    }

    // === PAGINACIÓN EN FRONTEND ===
    // Calcular paginación basada en los datos ya ordenados
    const itemsPerPage = RESULTS_PER_PAGE;
    const totalItems = visualMode ? visualTotalCount : (products ? products.length : 0);
    const totalPages = Math.ceil(totalItems / itemsPerPage);
    const startIndex = (requestPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedProducts = visualMode
        ? products
        : products ? products.slice(startIndex, endIndex) : [];

    // Renderizar los productos paginados
    displayFilteredProducts(paginatedProducts);
    displaySubcategoryFilters(subcategoriesWithCounts);
    updateSummary(query, mainCategory, totalItems);
    if (visualMode) updateVisualSummary(products, params, totalItems);
    if (visualMode) displayVisualPaginationControls(totalItems, visualHasNext);
    else displayPaginationControls(totalItems, totalPages);
}

// --- FUNCIONES DE RENDERIZADO ---
function displaySubcategoryFilters(subcategoriesWithCounts) {
    const container = document.getElementById('subcategory-filter-container');
    const labelEl = document.getElementById('category-filter-label');
    if (!container) return;
    const selected = new Set(
        Array.from(container.querySelectorAll('input[name="subcategory"]:checked')).map(cb => cb.value)
    );

    if (!subcategoriesWithCounts || subcategoriesWithCounts.length === 0) {
        container.innerHTML = "<p>No hay categorías disponibles.</p>";
        if (labelEl) labelEl.textContent = "Categoría";
        return;
    }

    // Determine if these are main categories or subcategories
    const params = new URLSearchParams(window.location.search);
    const mainCategory = params.get('category') || 'all';
    const isMainCategories = mainCategory === 'all';

    if (labelEl) {
        labelEl.textContent = isMainCategories ? "Categorías" : "Subcategorías";
    }

    // Ocultar categorías sin anuncios (Fase 2)
    const conAnuncios = subcategoriesWithCounts.filter(item => item.count > 0);
    if (conAnuncios.length === 0) {
        container.innerHTML = "<p>Sin categorías con anuncios por ahora.</p>";
        return;
    }
    container.innerHTML = conAnuncios.map(item => `
        <label class="subcategory-label">
            <input type="checkbox" name="subcategory" value="${esc(item.nombre)}">
            ${esc(item.nombre)} <span class="cat-count">(${esc(item.count)})</span>
        </label>
    `).join('');
    container.querySelectorAll('input[name="subcategory"]').forEach(cb => {
        cb.checked = selected.has(cb.value);
    });
    }

function displayFilteredProducts(ads) {
    const container = document.getElementById('results-container');
    const summary = document.getElementById('results-summary');

    if (!container || !summary) {
        console.error("Error crítico: No se encontraron los contenedores de resultados.");
        return;
    }

    if (!ads || ads.length === 0) {
        summary.innerHTML = `<p><strong>0 anuncios encontrados.</strong> Prueba con otros filtros.</p>`;
        renderResultCards(container, '', []);
        return;
    }

    summary.innerHTML = `<p><strong>Encontrados ${ads.length} anuncios</strong></p>`;
    // NO cambiar la clase, mantener el ID #results-container para que los media queries funcionen

    // Función para convertir URL de YouTube/Vimeo a embed
    const getVideoEmbedUrl = (videoUrl) => {
        if (!videoUrl) return null;
        
        // YouTube
        const youtubeRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
        const youtubeMatch = videoUrl.match(youtubeRegex);
        if (youtubeMatch) {
            return `https://www.youtube.com/embed/${youtubeMatch[1]}?rel=0&modestbranding=1`;
        }
        
        // Vimeo
        const vimeoRegex = /(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(\d+)/;
        const vimeoMatch = videoUrl.match(vimeoRegex);
        if (vimeoMatch) {
            return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
        }
        
        return null;
    };

    const adsHTML = ads.map(product => {
        // 1. Extraer la imagen correcta - formato unificado para todos los planes
        // Prioridad: imagen_portada > imagenes[0] > url_portada > url_galeria > placeholder
        let imagenUrl = null;
        
        if (product.imagen_portada) {
            imagenUrl = product.imagen_portada;
        } else if (product.imagenes && product.imagenes[0]?.url_imagen) {
            imagenUrl = product.imagenes[0].url_imagen;
        } else if (product.url_portada) {
            imagenUrl = product.url_portada;
        } else if (Array.isArray(product.url_galeria) && product.url_galeria.length > 0) {
            imagenUrl = product.url_galeria[0];
        } else if (product.url_galeria && typeof product.url_galeria === 'string') {
            imagenUrl = product.url_galeria;
        } else {
            imagenUrl = 'img/placeholder.jpg';
        }

        // 2. Asegurar que atributos_clave sea un objeto para la tarjeta
        let attrs = product.atributos_clave || {};
        if (typeof attrs === 'string') {
            try { attrs = JSON.parse(attrs); } catch(e) { attrs = {}; }
        }

        // 3. Crear el objeto limpio para la tarjeta
        const ad = { 
            ...product, 
            url_portada: imagenUrl, 
            atributos_clave: attrs 
        };
        const videoEmbedUrl = getVideoEmbedUrl(ad.url_video);
        const priceFormatted = new Intl.NumberFormat('es-PA', { style: 'currency', currency: 'PAB' }).format(ad.precio);
        const cardClass = ad.is_premium ? 'tarjeta-auto' : 'box';
        const categoria = ad.categoria ? ad.categoria.toLowerCase() : '';
        
        // SISTEMA DE DESTACADOS: Badges con coronas
        let cardExtraClass = '';

        // === LÓGICA DE BADGES CON CORONAS SEGÚN EL PLAN ===
        const plan = planVigente(ad); // solo cuenta si featured_until está en el futuro
        let crownBadgeHTML = '';
        
        if (plan === 'basico') {
            crownBadgeHTML = `<div class="card-crown-badge"><i class="fas fa-crown crown-bronze"></i></div>`;
            cardExtraClass = 'card-basico';
        } else if (plan === 'premium') {
            crownBadgeHTML = `<div class="card-crown-badge"><i class="fas fa-crown crown-silver"></i></div>`;
            cardExtraClass = 'card-premium';
        } else if (plan === 'top') {
            crownBadgeHTML = `<div class="card-crown-badge"><i class="fas fa-crown crown-gold"></i></div>`;
            cardExtraClass = 'card-top';
        } else if (plan === 'destacado') {
            crownBadgeHTML = `<div class="card-crown-badge"><i class="fas fa-crown crown-gold"></i></div>`;
            cardExtraClass = 'card-destacado';
        } else if (plan === 'elite') {
            crownBadgeHTML = `<div class="card-crown-badge"><i class="fas fa-gem crown-diamond"></i></div>`;
            cardExtraClass = 'card-elite';
        }
        
        // Badge de urgente con ícono de reloj
        let urgentBadge = '';
        if (ad.enhancements && ad.enhancements.is_urgent) {
            urgentBadge = '<span class="badge-urgent" title="Urgente"><i class="fas fa-clock"></i></span>';
        }

        // --- DETALLES DE VEHÍCULOS (desde JSONB) ---
        let vehicleDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;
            const categoria = ad.categoria.toLowerCase();
            
            // SOLO mostrar si es categoría de VEHÍCULO
            if (categoria.includes('vehículo') || categoria.includes('auto') || categoria.includes('carro') || categoria.includes('moto')) {
                if (attr.marca || attr.anio || attr.transmision || attr.combustible || attr.kilometraje) {
                    let details = [];
                    if (attr.marca) details.push(`<span><i class="fas fa-car"></i> ${attr.marca}</span>`);
                    if (attr.anio) details.push(`<span><i class="fas fa-calendar-alt"></i> ${attr.anio}</span>`);
                    if (attr.kilometraje) details.push(`<span><i class="fas fa-tachometer-alt"></i> ${attr.kilometraje.toLocaleString()} km</span>`);
                    if (attr.transmision) details.push(`<span><i class="fas fa-cogs"></i> ${attr.transmision}</span>`);
                    if (attr.combustible) details.push(`<span><i class="fas fa-gas-pump"></i> ${attr.combustible}</span>`);
                    
                    if (details.length > 0) {
                        vehicleDetailsHTML = `<div class="vehicle-details">${details.slice(0, 3).join('')}</div>`;
                    }
                }
            }
        }
        
        // --- DETALLES DE INMUEBLES (desde JSONB) ---
        let realEstateDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;
            const categoria = ad.categoria.toLowerCase();
            
            // SOLO mostrar si es categoría de INMUEBLE
            if (categoria.includes('inmueble') || categoria.includes('casa') || categoria.includes('apartamento') || categoria.includes('propiedad')) {
                if (attr.m2 || attr.habitaciones || attr.baños) {
                    let details = [];
                    if (attr.m2) details.push(`<span><i class="fas fa-ruler-combined"></i> ${attr.m2} m²</span>`);
                    if (attr.habitaciones) details.push(`<span><i class="fas fa-bed"></i> ${attr.habitaciones} hab</span>`);
                    if (attr.baños) details.push(`<span><i class="fas fa-bath"></i> ${attr.baños} baños</span>`);
                    
                    if (details.length > 0) {
                        realEstateDetailsHTML = `<div class="real-estate-details">${details.join('')}</div>`;
                    }
                }
            }
        }

        // --- SECCIÓN: Iconos de atributos de electrónica ---
        let electronicsDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;

            // Lista de subcategorías de electrónica
            const electronicsSubcats = ["celulares y teléfonos", "computadoras", "consolas y videojuegos", "audio y video", "fotografía", "electrónica"];

            // Solo mostrar si es categoría Electrónica
            if (electronicsSubcats.some(subcat => categoria.includes(subcat))) {
                let details = [];

                if (attr.marca) details.push(`<span><i class="fas fa-tag"></i> ${attr.marca}</span>`);
                if (attr.modelo) details.push(`<span><i class="fas fa-mobile-alt"></i> ${attr.modelo}</span>`);
                if (attr.almacenamiento) details.push(`<span><i class="fas fa-hdd"></i> ${attr.almacenamiento} GB</span>`);
                if (attr.memoria_ram) details.push(`<span><i class="fas fa-microchip"></i> ${attr.memoria_ram} GB RAM</span>`);
                if (attr.procesador) details.push(`<span><i class="fas fa-microchip"></i> ${attr.procesador}</span>`);
                if (attr.tipo_computadora) details.push(`<span><i class="fas fa-laptop"></i> ${attr.tipo_computadora}</span>`);
                if (attr.plataforma) details.push(`<span><i class="fas fa-gamepad"></i> ${attr.plataforma}</span>`);
                if (attr.condicion) details.push(`<span><i class="fas fa-star"></i> ${attr.condicion}</span>`);
                if (attr.tipo_articulo) details.push(`<span><i class="fas fa-microchip"></i> ${attr.tipo_articulo}</span>`);

                // Mostrar solo los primeros 3 atributos para no saturar la tarjeta
                if (details.length > 0) {
                    electronicsDetailsHTML = `
                        <div class="electronics-details">
                            ${details.slice(0, 3).join('')}
                        </div>
                    `;
                }
            }
        }

        // --- SECCIÓN: Iconos de atributos de hogar y muebles ---
        let homeFurnitureDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;

            // Lista de subcategorías de hogar
            const homeFurnitureSubcats = ["Artículos de Cocina", "Decoración", "Electrodomésticos", "Jardín y Exterior", "Muebles"];

            // Solo mostrar si es categoría Hogar/Muebles
            if (attr.subcategoria && homeFurnitureSubcats.includes(attr.subcategoria)) {
                let details = [];

                // Iconos específicos por tipo de electrodoméstico
                if (attr.tipo_electrodomestico) {
                    const electroIcon = {
                        'Refrigerador': 'fas fa-snowflake',
                        'Lavadora': 'fas fa-tint',
                        'Microondas': 'fas fa-fire',
                        'Estufa': 'fas fa-fire-alt',
                        'Licuadora': 'fas fa-blender',
                        'Aspiradora': 'fas fa-wind'
                    };
                    const icon = electroIcon[attr.tipo_electrodomestico] || 'fas fa-plug';
                    details.push(`<span><i class="${icon}"></i> ${attr.tipo_electrodomestico}</span>`);
                }

                if (attr.tipo_mueble) details.push(`<span><i class="fas fa-couch"></i> ${attr.tipo_mueble}</span>`);
                if (attr.tipo_articulo) details.push(`<span><i class="fas fa-couch"></i> ${attr.tipo_articulo}</span>`);
                if (attr.tipo_decoracion) details.push(`<span><i class="fas fa-paint-brush"></i> ${attr.tipo_decoracion}</span>`);
                if (attr.material) details.push(`<span><i class="fas fa-cube"></i> ${attr.material}</span>`);
                if (attr.marca) details.push(`<span><i class="fas fa-tag"></i> ${attr.marca}</span>`);
                if (attr.color) details.push(`<span><i class="fas fa-palette"></i> ${attr.color}</span>`);
                if (attr.condicion) details.push(`<span><i class="fas fa-check-circle"></i> ${attr.condicion}</span>`);

                // Mostrar solo los primeros 3 atributos
                if (details.length > 0) {
                    homeFurnitureDetailsHTML = `
                        <div class="home-furniture-details">
                            ${details.slice(0, 3).join('')}
                        </div>
                    `;
                }
            }
        }
        // --- SECCIÓN: Iconos de atributos de moda y belleza ---
        let fashionDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;
            
            // Lista de subcategorías de moda
            const fashionSubcats = ["ropa de mujer", "ropa de hombre", "ropa de niños", "calzado", "bolsos y carteras", "accesorios", "joyería y relojes", "salud y belleza", "moda y belleza"];
            
            // Solo mostrar si es categoría Moda y Belleza
            if (fashionSubcats.some(subcat => categoria.includes(subcat))) {
                let details = [];
                
                if (attr.tipo_prenda) details.push(`<span><i class="fas fa-tshirt"></i> ${attr.tipo_prenda}</span>`);
                if (attr.tipo_calzado) details.push(`<span><i class="fas fa-shoe-prints"></i> ${attr.tipo_calzado}</span>`);
                if (attr.tipo_bolso) details.push(`<span><i class="fas fa-shopping-bag"></i> ${attr.tipo_bolso}</span>`);
                if (attr.tipo_accesorio) details.push(`<span><i class="fas fa-glasses"></i> ${attr.tipo_accesorio}</span>`);
                if (attr.tipo_joya) details.push(`<span><i class="fas fa-gem"></i> ${attr.tipo_joya}</span>`);
                if (attr.tipo_producto) details.push(`<span><i class="fas fa-spray-can"></i> ${attr.tipo_producto}</span>`);
                if (attr.talla) details.push(`<span><i class="fas fa-ruler"></i> Talla ${attr.talla}</span>`);
                if (attr.talla_calzado) details.push(`<span><i class="fas fa-ruler"></i> Talla ${attr.talla_calzado}</span>`);
                if (attr.marca) details.push(`<span><i class="fas fa-tag"></i> ${attr.marca}</span>`);
                if (attr.condicion) details.push(`<span><i class="fas fa-check-circle"></i> ${attr.condicion}</span>`);
                
                // Mostrar solo los primeros 3 atributos
                if (details.length > 0) {
                    fashionDetailsHTML = `
                        <div class="fashion-details">
                            ${details.slice(0, 3).join('')}
                        </div>
                    `;
                }
            }
        }

        // --- SECCIÓN: Iconos de atributos de deportes y hobbies ---
        let sportsDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;
            const categoria = ad.categoria.toLowerCase();
            
            const sportsSubcats = ["Bicicletas", "Coleccionables", "Deportes", "Instrumentos Musicales", "Libros, Revistas y Comics", "Otros Hobbies"];
            
            if (attr.subcategoria && sportsSubcats.includes(attr.subcategoria)) {
                let details = [];
                
                // Iconos específicos por subcategoría
                if (attr.tipo_bicicleta) details.push(`<span><i class="fas fa-bicycle"></i> ${attr.tipo_bicicleta}</span>`);
                if (attr.tipo_instrumento) details.push(`<span><i class="fas fa-music"></i> ${attr.tipo_instrumento}</span>`);
                if (attr.tipo_articulo) details.push(`<span><i class="fas fa-trophy"></i> ${attr.tipo_articulo}</span>`);
                if (attr.marca) details.push(`<span><i class="fas fa-tag"></i> ${attr.marca}</span>`);
                if (attr.aro) details.push(`<span><i class="fas fa-circle-notch"></i> Aro ${attr.aro}</span>`);
                if (attr.condicion) details.push(`<span><i class="fas fa-star"></i> ${attr.condicion}</span>`);
                
                if (details.length > 0) {
                    sportsDetailsHTML = `
                        <div class="sports-details">
                            ${details.slice(0, 3).join('')}
                        </div>
                    `;
                }
            }
        }

        // --- SECCIÓN: Iconos de atributos de mascotas ---
        let petsDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;
            const categoria = ad.categoria.toLowerCase();
            
            const petsSubcats = ["Perros", "Gatos", "Aves", "Peces", "Otros Animales", "Accesorios para Mascotas"];
            
            if (attr.subcategoria && petsSubcats.includes(attr.subcategoria)) {
                let details = [];
                
                if (attr.tipo_anuncio) details.push(`<span><i class="fas fa-paw"></i> ${attr.tipo_anuncio}</span>`);
                if (attr.tipo_accesorio) details.push(`<span><i class="fas fa-bone"></i> ${attr.tipo_accesorio}</span>`);
                if (attr.raza) details.push(`<span><i class="fas fa-dog"></i> ${attr.raza}</span>`);
                if (attr.edad_mascota) details.push(`<span><i class="fas fa-birthday-cake"></i> ${attr.edad_mascota}</span>`);
                if (attr.genero) details.push(`<span><i class="fas fa-venus-mars"></i> ${attr.genero}</span>`);
                if (attr.marca) details.push(`<span><i class="fas fa-tag"></i> ${attr.marca}</span>`);
                
                if (details.length > 0) {
                    petsDetailsHTML = `
                        <div class="pets-details">
                            ${details.slice(0, 3).join('')}
                        </div>
                    `;
                }
            }
        }

        // --- SECCIÓN: Iconos de atributos de servicios ---
        let servicesDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;
            const categoria = ad.categoria.toLowerCase();
            
            const servicesSubcats = ["Servicios de Construcción", "Servicios de Educación", "Servicios de Eventos", "Servicios de Salud", "Servicios de Tecnología", "Servicios para el Hogar", "Otros Servicios"];
            
            if (attr.subcategoria && servicesSubcats.includes(attr.subcategoria)) {
                let details = [];
                
                if (attr.tipo_servicio) details.push(`<span><i class="fas fa-wrench"></i> ${attr.tipo_servicio}</span>`);
                if (attr.modalidad) details.push(`<span><i class="fas fa-location-arrow"></i> ${attr.modalidad}</span>`);
                if (attr.experiencia) details.push(`<span><i class="fas fa-award"></i> ${attr.experiencia}</span>`);
                
                if (details.length > 0) {
                    servicesDetailsHTML = `
                        <div class="services-details">
                            ${details.slice(0, 3).join('')}
                        </div>
                    `;
                }
            }
        }

        // --- SECCIÓN: Iconos de atributos de negocios ---
        let businessDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;
            const categoria = ad.categoria.toLowerCase();
            
            const businessSubcats = ["Equipos para Negocios", "Maquinaria para Negocios", "Negocios en Venta"];
            
            if (attr.subcategoria && businessSubcats.includes(attr.subcategoria)) {
                let details = [];
                
                if (attr.tipo_negocio) details.push(`<span><i class="fas fa-briefcase"></i> ${attr.tipo_negocio}</span>`);
                if (attr.tipo_equipo) details.push(`<span><i class="fas fa-cogs"></i> ${attr.tipo_equipo}</span>`);
                if (attr.marca) details.push(`<span><i class="fas fa-tag"></i> ${attr.marca}</span>`);
                if (attr.modelo) details.push(`<span><i class="fas fa-barcode"></i> ${attr.modelo}</span>`);
                if (attr.años_operacion) details.push(`<span><i class="fas fa-calendar-check"></i> ${attr.años_operacion}</span>`);
                if (attr.incluye) details.push(`<span><i class="fas fa-check-circle"></i> ${attr.incluye}</span>`);
                if (attr.razon_venta) details.push(`<span><i class="fas fa-info-circle"></i> ${attr.razon_venta}</span>`);
                if (attr.condicion) details.push(`<span><i class="fas fa-star"></i> ${attr.condicion}</span>`);
                
                if (details.length > 0) {
                    businessDetailsHTML = `
                        <div class="business-details">
                            ${details.slice(0, 3).join('')}
                        </div>
                    `;
                }
            }
        }

        // --- SECCIÓN: Iconos de atributos de comunidad ---
        let communityDetailsHTML = '';
        if (ad.atributos_clave && typeof ad.atributos_clave === 'object' && ad.categoria) {
            const attr = ad.atributos_clave;
            const categoria = ad.categoria.toLowerCase();

            const communitySubcats = ["Clases y Cursos", "Eventos", "Otros"];
            
            if (attr.subcategoria && communitySubcats.includes(attr.subcategoria)) {
                let details = [];
                
                if (attr.tipo_evento) details.push(`<span><i class="fas fa-calendar-day"></i> ${attr.tipo_evento}</span>`);
                if (attr.tipo_actividad) details.push(`<span><i class="fas fa-users"></i> ${attr.tipo_actividad}</span>`);
                if (attr.tipo_clase) details.push(`<span><i class="fas fa-chalkboard-teacher"></i> ${attr.tipo_clase}</span>`);
                if (attr.nivel) details.push(`<span><i class="fas fa-chart-line"></i> ${attr.nivel}</span>`);
                if (attr.modalidad) details.push(`<span><i class="fas fa-map-marker-alt"></i> ${attr.modalidad}</span>`);
                if (attr.fecha_evento) details.push(`<span><i class="fas fa-calendar-alt"></i> ${attr.fecha_evento}</span>`);
                
                if (details.length > 0) {
                    communityDetailsHTML = `
                        <div class="community-details">
                            ${details.slice(0, 3).join('')}
                        </div>
                    `;
                }
            }
        }

        // ✅ FASE 2: la tarjeta vive en un archivo compartido (tarjeta-anuncio.js)
        // — mismo HTML que el perfil del vendedor y la sección "Más anuncios" del detalle.
        return tarjetaAnuncioHTML(ad);
    }).join('');
        renderResultCards(container, adsHTML, ads);
    observarImpresiones(container, 'busqueda');

    // ✅ FIJAR: Destruir Swipers previos y guardar referencias
    const existingGallerySwipers = window.activeGallerySwipers || [];
    existingGallerySwipers.forEach(swiper => swiper.destroy());
    window.activeGallerySwipers = [];

    // Inicializar Swiper para cada tarjeta .mini-gallery
    document.querySelectorAll('.mini-gallery').forEach(el => {
      const slides = el.querySelectorAll('.swiper-slide').length;
      const hasMultipleSlides = slides > 1;
      const nextEl = el.querySelector('.swiper-button-next');
      const prevEl = el.querySelector('.swiper-button-prev');

      const swiperConfig = {
        loop: hasMultipleSlides,
        pagination: {
          el: el.querySelector('.swiper-pagination'),
          clickable: true
        },
        slidesPerView: 1,
        autoplay: false,
        // Habilitar swipe táctil para móviles
        allowTouchMove: true,
        touchRatio: 1,
        touchAngle: 45,
        grabCursor: true,
        simulateTouch: true,
      };

      // Solo agregar navegación si hay múltiples slides y los elementos existen
      if (hasMultipleSlides && nextEl && prevEl) {
        swiperConfig.navigation = {
          nextEl: nextEl,
          prevEl: prevEl,
        };
      }

      const swiper = new Swiper(el, swiperConfig);
      window.activeGallerySwipers.push(swiper);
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
    container.addEventListener('click', container._cardClickListener);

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
    console.log('Inicializando likes en tarjetas...');
    try {
        initializeAllCardLikes();
        console.log('Likes inicializados correctamente');
    } catch (error) {
        console.error('Error inicializando likes:', error);
    }
}

// ✅ FUNCIÓN DE CONTACTO - Abre WhatsApp o muestra diálogo
function contactar(adId, contactPhone) {
    if (!contactPhone) {
        alert('No hay número de teléfono disponible para contactar.');
        return;
    }
    
    // Limpiar números (solo dígitos y +)
    const cleanPhone = contactPhone.replace(/\D/g, '');
    
    if (cleanPhone) {
        // Abrir WhatsApp Web con mensaje predeterminado
        const message = encodeURIComponent('Hola, estoy interesado en tu anuncio. ¿Podrías brindarme más información?');
        window.open(`https://wa.me/${cleanPhone}?text=${message}`, '_blank');
    }
}

function translateResults(text) {
    return window.mcI18n && typeof window.mcI18n.t === 'function'
        ? window.mcI18n.t(text)
        : text;
}

function updateVisualSummary(products, params, totalCount) {
    const summary = document.getElementById('results-summary');
    const container = document.getElementById('results-container');
    if (!summary || !container) return;

    const brand = params.get('visual_brand') || '';
    const model = params.get('visual_model') || '';
    const type = params.get('visual_type') || '';
    const identity = [brand, model].filter(Boolean).join(' ') || type || 'el objeto';
    const exactCount = products.filter(ad => ad._visualMatch === 'exact').length;
    const candidateCount = products.filter(ad => ad._visualMatch === 'candidate').length;
    const relatedCount = products.length - exactCount - candidateCount;
    let headingText;

    if (exactCount) {
        headingText = 'Anuncios con datos que coinciden con ' + identity;
    } else if (candidateCount) {
        headingText = 'Posible identificación: ' + identity;
    } else if (relatedCount) {
        headingText = 'Sin coincidencias exactas. Opciones relacionadas';
    } else {
        summary.textContent = translateResults(`No encontramos coincidencias para ${identity}. Prueba otra foto o cambia los filtros.`);
        return;
    }

    summary.textContent = translateResults(`Mostrados ${products.length} de ${totalCount} anuncios.`);
    const heading = document.createElement('h2');
    heading.textContent = translateResults(headingText);
    heading.style.gridColumn = '1 / -1';
    heading.className = 'visual-results-heading';
    container.prepend(heading);
}

function updateSummary(query, category, count) {
    const summaryElement = document.getElementById('results-summary');
    if (!summaryElement) return;
    let text = `Encontrados <strong>${esc(count)}</strong> anuncios`;
    if (category !== 'all') text += ` en <strong>${esc(category)}</strong>`;
    summaryElement.innerHTML = text;
}

function displayError(message) {
    const container = document.getElementById('results-container');
    if (container) container.innerHTML = `<p class="no-results">${esc(message)}</p>`;
}

// --- FUNCIÓN DE PAGINACIÓN ---
function displayPaginationControls(totalCount, totalPagesParam) {
    const paginationContainer = document.getElementById('pagination-controls');
    if (!paginationContainer) return;

    // Usar el parámetro pasado o calcularlo
    const totalPages = totalPagesParam || Math.ceil(totalCount / RESULTS_PER_PAGE);
    paginationContainer.innerHTML = ''; // Limpiar controles existentes

    if (totalPages <= 1) return; // No mostrar paginación si solo hay una página

    // Botón "Anterior"
    const prevButton = document.createElement('button');
    prevButton.textContent = 'Anterior';
    prevButton.disabled = currentPage === 1;
    prevButton.addEventListener('click', () => {
        currentPage--;
        loadAndFilterResults();
        // Scroll hacia arriba al cambiar de página
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    paginationContainer.appendChild(prevButton);

    // Números de página
    for (let i = 1; i <= totalPages; i++) {
        const pageButton = document.createElement('button');
        pageButton.textContent = i;
        pageButton.classList.toggle('active', i === currentPage);
        pageButton.addEventListener('click', () => {
            currentPage = i;
            loadAndFilterResults();
            // Scroll hacia arriba al cambiar de página
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        paginationContainer.appendChild(pageButton);
    }

    // Botón "Siguiente"
    const nextButton = document.createElement('button');
    nextButton.textContent = 'Siguiente';
    nextButton.disabled = currentPage === totalPages;
    nextButton.addEventListener('click', () => {
        currentPage++;
        loadAndFilterResults();
        // Scroll hacia arriba al cambiar de página
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    paginationContainer.appendChild(nextButton);
}

function displayVisualPaginationControls(totalCount, hasNext) {
    const paginationContainer = document.getElementById('pagination-controls');
    if (!paginationContainer) return;
    paginationContainer.innerHTML = '';
    if (totalCount <= RESULTS_PER_PAGE && currentPage === 1) return;

    const previousButton = document.createElement('button');
    previousButton.textContent = 'Anterior';
    previousButton.disabled = currentPage === 1;
    previousButton.addEventListener('click', () => {
        if (currentPage <= 1) return;
        currentPage--;
        loadAndFilterResults();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    paginationContainer.appendChild(previousButton);

    const pageLabel = document.createElement('span');
    pageLabel.textContent = translateResults(`Página ${currentPage} · ${totalCount} anuncios`);
    pageLabel.setAttribute('aria-live', 'polite');
    paginationContainer.appendChild(pageLabel);

    const nextButton = document.createElement('button');
    nextButton.textContent = 'Siguiente';
    nextButton.disabled = !hasNext;
    nextButton.addEventListener('click', () => {
        const nextCursor = visualPageCursors[currentPage];
        if (!hasNext || !nextCursor) return;
        currentPage++;
        loadAndFilterResults();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    paginationContainer.appendChild(nextButton);
}

// --- INICIALIZACIÓN Y EVENT LISTENERS ---
document.addEventListener('DOMContentLoaded', async () => {
    // Inicializar carrusel del hero de categoría
    initializeCategoryHero();

    const params = new URLSearchParams(window.location.search);
    const mainCategoryName = params.get('category');

    // No precargar subcategorías en la inicialización - se hará en loadAndFilterResults
    // Esto evita errores cuando no hay categoría específica seleccionada
    displaySubcategoryFilters([]);

    await loadAndFilterResults();

    const applyBtn = document.getElementById('apply-filters-btn');
    if (applyBtn) {
        applyBtn.addEventListener('click', () => {
            resetVisualPagination();
            loadAndFilterResults();
        });
    }

    // Limpiar filtros cuando se cambia la URL (navegación del navegador)
    window.addEventListener('popstate', () => {
        // Limpiar checkboxes de filtros
        document.querySelectorAll('input[name="subcategory"]').forEach(cb => cb.checked = false);
        // Limpiar campos de precio
        document.getElementById('price-min').value = '';
        document.getElementById('price-max').value = '';
        resetVisualPagination();
        loadAndFilterResults();
    });
});
// === CONEXIÓN DEL DROPDOWN DE ORDENAMIENTO (Fase 2) ===
const sortSelectEl = document.getElementById('sort-select');
if (sortSelectEl) {
    sortSelectEl.addEventListener('change', () => {
        resetVisualPagination();
        loadAndFilterResults();
    });
}
