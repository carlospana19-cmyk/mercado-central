import { initMessagesSection } from './messages-logic.js';
import { supabase } from './supabase-client.js';
import { districtsByProvince } from './config-locations.js';
import {
    getSellerReviews,
    getSellerReviewStats,
    generateReviewStatsHTML,
    generateReviewHTML,
    ReviewModal
} from './reviews-logic.js';

let currentUserId = null;
let currentFilter = 'todos';

// Paginación de "Mis Anuncios": 12 por página (filas completas con 1, 2, 3 o 4 columnas)
const ADS_PER_PAGE = 12;
let currentPage = 1;
let allAds = [];

// Al cargar la página
document.addEventListener('DOMContentLoaded', async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
        window.location.href = 'login.html';
        return;
    }
    currentUserId = user.id;
    try {
        const {data: membership} = await supabase.from('crm_memberships').select('active').eq('user_id',user.id).maybeSingle();
        const crmLink = document.getElementById('my-business-link');
        if (membership?.active && crmLink) {crmLink.hidden=false;crmLink.style.display='inline-block';}
    } catch { /* Keep the existing profile usable if CRM is unavailable. */ }

    // Las opciones deben existir antes de asignar los valores guardados del perfil.
    await loadLocationOptions();
    await loadUserProfile();
    await loadUserAds();
    
    // Inicializar event listeners
    initializeEventListeners();
    document.querySelector('.panel-unificado-container')?.removeAttribute('inert');
    document.getElementById('panel-loading')?.remove();
    await initMessagesSection(user);
    
});

// ========================================
// CARGAR PERFIL DEL USUARIO
// ========================================
async function loadUserProfile() {
    try {
        const { data: profile, error } = await supabase
            .from('profiles')
            .select('id, nombre_completo, nombre_negocio, url_foto_perfil, telefono, whatsapp, provincia, distrito, descripcion, tipo_negocio, created_at, updated_at')
            .eq('id', currentUserId)
            .single();

        if (error && error.code !== 'PGRST116') {
            console.error('Error al cargar perfil:', error);
            return;
        }

        const { data: { user } } = await supabase.auth.getUser();
        document.getElementById('email').value = user.email || '';
        document.getElementById('email-value').textContent = user.email || '';

        if (profile) {
            // Header del perfil
            document.getElementById('header-full-name').textContent = profile.nombre_completo || 'Usuario';
            document.getElementById('header-business-name').textContent = profile.nombre_negocio || 'Cuenta Personal';
            document.getElementById('phone-value').textContent = profile.telefono || '-';
            document.getElementById('whatsapp-value').textContent = profile.whatsapp || '-';

            // Formulario
            document.getElementById('full-name').value = profile.nombre_completo || '';
            document.getElementById('phone').value = profile.telefono || '';
            document.getElementById('whatsapp').value = profile.whatsapp || '';
            document.getElementById('business-name').value = profile.nombre_negocio || '';
            document.getElementById('business-type').value = profile.tipo_negocio || '';
            document.getElementById('description').value = profile.descripcion || '';
            const provinceSelect = document.getElementById('location-province');
            if (profile.provincia && !Array.from(provinceSelect.options).some(option => option.value === profile.provincia)) {
                provinceSelect.add(new Option(profile.provincia, profile.provincia));
            }
            provinceSelect.value = profile.provincia || '';

            if (profile.url_foto_perfil) {
                document.getElementById('profile-photo-header').src = profile.url_foto_perfil;
            }

            if (profile.provincia) {
                await updateDistricts(profile.provincia);
                const districtSelect = document.getElementById('location-district');
                if (profile.distrito && !Array.from(districtSelect.options).some(option => option.value === profile.distrito)) {
                    districtSelect.add(new Option(profile.distrito, profile.distrito));
                    districtSelect.disabled = false;
                }
                districtSelect.value = profile.distrito || '';
            }

            updateCharCounts();
        }
    } catch (err) {
        console.error('Error en loadUserProfile:', err);
    }
}

// ========================================
// CARGAR ANUNCIOS DEL USUARIO
// ========================================
async function loadUserAds() {
    try {
        const { data: ads, error } = await supabase
            .from('anuncios')
            .select('*, imagenes(url_imagen), profiles(url_foto_perfil, nombre_negocio)')
            .eq('user_id', currentUserId);

        if (error) {
            console.error('Error al cargar anuncios:', error);
            document.getElementById('my-ads-container').innerHTML = '<p class="error-message">Error al cargar los anuncios.</p>';
            return;
        }

        // Actualizar estadísticas
        const totalAds = ads.length;
        const activeAds = ads.filter(ad => !ad.is_sold).length;
        const soldAds = ads.filter(ad => ad.is_sold).length;

        document.getElementById('total-ads').textContent = totalAds;
        document.getElementById('active-ads').textContent = activeAds;
        document.getElementById('sold-ads').textContent = soldAds;

        allAds = ads;

        if (ads.length === 0) {
            document.getElementById('my-ads-container').innerHTML = '<p class="no-ads-message">No tienes anuncios aún. <a href="publicar.html">¡Crea uno!</a></p>';
            renderPagination(0);
            return;
        }

        renderAds(ads);
    } catch (err) {
        console.error('Error en loadUserAds:', err);
    }
}

// ========================================
// RENDERIZAR ANUNCIOS
// ========================================
function renderAds(ads) {
    const container = document.getElementById('my-ads-container');
    
    const filteredAds = ads.filter(ad => {
        if (currentFilter === 'activos') return !ad.is_sold;
        if (currentFilter === 'vendidos') return ad.is_sold;
        return true;
    });

    if (filteredAds.length === 0) {
        container.innerHTML = '<p class="no-ads-message">No hay anuncios en esta categoría.</p>';
        renderPagination(0);
        return;
    }

    // Paginación: solo se pintan los anuncios de la página actual
    const totalPages = Math.ceil(filteredAds.length / ADS_PER_PAGE);
    if (currentPage > totalPages) currentPage = totalPages; // p. ej. se eliminó el último anuncio de la última página
    if (currentPage < 1) currentPage = 1;
    const pageAds = filteredAds.slice((currentPage - 1) * ADS_PER_PAGE, currentPage * ADS_PER_PAGE);
    renderPagination(totalPages);

    container.innerHTML = pageAds.map(ad => {
        const imageUrl = ad.imagenes && ad.imagenes.length > 0 
            ? ad.imagenes[0].url_imagen 
            : ad.url_portada || 'images/placeholder.jpg';

        const soldBadge = ad.is_sold ? '<div class="badge-sold">VENDIDO</div>' : '';
        const soldClass = ad.is_sold ? 'card-sold' : '';

        return `
            <div class="dashboard-card unified-card ${soldClass}" data-ad-id="${ad.id}">
                ${soldBadge}
                <a href="detalle-producto.html?id=${ad.id}" class="card-image-link">
                    <img src="${imageUrl}" alt="${ad.titulo}" class="dashboard-ad-image ${ad.is_sold ? 'image-sold' : ''}">
                </a>
                <div class="dashboard-ad-info">
                    <a href="detalle-producto.html?id=${ad.id}" class="card-title-link">
                        <div class="dashboard-ad-title">
                            <h3>${ad.titulo}</h3>
                        </div>
                    </a>
                    <div class="dashboard-ad-price">
                        ${ad.precio ? `$${ad.precio.toLocaleString('es-PA')}` : 'Precio a convenir'}
                    </div>
                    <div class="dashboard-ad-category">
                        <i class="fas fa-tag"></i> ${ad.categoria || 'Sin categoría'}
                    </div>
                </div>
                <div class="dashboard-ad-actions">
                    <a href="detalle-producto.html?id=${ad.id}" class="btn-view" title="Ver anuncio">
                        <i class="fas fa-eye"></i> Ver
                    </a>
                    <a href="editar-anuncio.html?id=${ad.id}" class="btn-edit" title="Editar anuncio">
                        <i class="fas fa-edit"></i> Editar
                    </a>
                    <button class="btn-sold toggle-sold-btn" data-ad-id="${ad.id}" title="${ad.is_sold ? 'Reactivar anuncio' : 'Marcar como vendido'}">
                        <i class="fas fa-${ad.is_sold ? 'redo' : 'check'}"></i> ${ad.is_sold ? 'Reactivar' : 'Vendido'}
                    </button>
                    <button class="btn-delete delete-btn" data-ad-id="${ad.id}" title="Eliminar anuncio">
                        <i class="fas fa-trash"></i> Eliminar
                    </button>
                </div>
            </div>
        `;
    }).join('');

    // ✅ FIJAR: Usar event delegation en lugar de listeners duplicados
    const adsContainer = document.getElementById('my-ads-container');
    
    if (adsContainer._adButtonListener) {
        adsContainer.removeEventListener('click', adsContainer._adButtonListener);
    }
    
    adsContainer._adButtonListener = (e) => {
        const toggleBtn = e.target.closest('.toggle-sold-btn');
        const deleteBtn = e.target.closest('.delete-btn');
        
        if (toggleBtn) {
            toggleSoldStatus(toggleBtn.dataset.adId);
        } else if (deleteBtn) {
            deleteAd(deleteBtn.dataset.adId);
        }
    };
    
    adsContainer.addEventListener('click', adsContainer._adButtonListener);
}

// ========================================
// PAGINACIÓN DE MIS ANUNCIOS
// ========================================
// Números de página a mostrar: todos si son pocos; si no, primera, última y vecinas de la actual con "…"
function getPageItems(current, total) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const items = [1];
    const from = Math.max(2, current - 1);
    const to = Math.min(total - 1, current + 1);
    if (from > 2) items.push('…');
    for (let i = from; i <= to; i++) items.push(i);
    if (to < total - 1) items.push('…');
    items.push(total);
    return items;
}

function renderPagination(totalPages) {
    const nav = document.getElementById('my-ads-pagination');
    if (!nav) return;

    // Con una sola página (o sin anuncios) no hace falta paginación
    if (totalPages <= 1) {
        nav.innerHTML = '';
        return;
    }

    const numeros = getPageItems(currentPage, totalPages).map(item => {
        if (item === '…') return '<span class="page-ellipsis" aria-hidden="true">…</span>';
        const activa = item === currentPage;
        return `<button type="button" class="page-btn${activa ? ' active' : ''}" data-page="${item}" aria-label="Página ${item}"${activa ? ' aria-current="page"' : ''}>${item}</button>`;
    }).join('');

    nav.innerHTML = `
        <button type="button" class="page-btn page-prev" data-page="${currentPage - 1}"${currentPage === 1 ? ' disabled' : ''}>Anterior</button>
        ${numeros}
        <button type="button" class="page-btn page-next" data-page="${currentPage + 1}"${currentPage === totalPages ? ' disabled' : ''}>Siguiente</button>
    `;
}

// ========================================
// TOGGLE SOLD STATUS
// ========================================
async function toggleSoldStatus(adId) {
    try {
        const btn = document.querySelector(`[data-ad-id="${adId}"].toggle-sold-btn`);
        const card = document.querySelector(`[data-ad-id="${adId}"].unified-card`);
        
        const { data: ad, error: fetchError } = await supabase
            .from('anuncios')
            .select('is_sold')
            .eq('id', adId)
            .single();

        if (fetchError) throw fetchError;

        const newStatus = !ad.is_sold;
        const { error: updateError } = await supabase
            .from('anuncios')
            .update({ is_sold: newStatus })
            .eq('id', adId);

        if (updateError) throw updateError;

        // Actualizar UI
        btn.textContent = newStatus ? '✓ Reactivar' : '✓ Vendido';
        if (newStatus) {
            card.classList.add('card-sold');
        } else {
            card.classList.remove('card-sold');
        }

        // Recargar datos
        await loadUserAds();
    } catch (err) {
        console.error('Error al cambiar estado de venta:', err);
        alert('Error al actualizar el estado del anuncio');
    }
}

// ========================================
// ELIMINAR ANUNCIO
// ========================================
async function deleteAd(adId) {
    if (!confirm('¿Estás seguro de eliminar este anuncio? Esta acción no se puede deshacer.')) {
        return;
    }

    try {
        const { error } = await supabase
            .from('anuncios')
            .delete()
            .eq('id', adId);

        if (error) throw error;

        await loadUserAds();
    } catch (err) {
        console.error('Error al eliminar anuncio:', err);
        alert('Error al eliminar el anuncio');
    }
}

// ========================================
// MANEJO DE FOTO DE PERFIL
// ========================================
async function handlePhotoUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        alert('Por favor selecciona una imagen válida');
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        alert('La imagen no debe pesar más de 5MB');
        return;
    }

    try {
        const uploadBtn = document.getElementById('upload-photo-btn');
        uploadBtn.disabled = true;

        const fileName = `${currentUserId}/profile-${Date.now()}.${file.type.split('/')[1]}`;

        const { error: uploadError } = await supabase.storage
            .from('imagenes_anuncios')
            .upload(fileName, file);

        if (uploadError) {
            alert('Error al subir la foto. Intenta de nuevo.');
            uploadBtn.disabled = false;
            return;
        }

        const { data: { publicUrl } } = supabase.storage
            .from('imagenes_anuncios')
            .getPublicUrl(fileName);

        const { error: dbError } = await supabase
            .from('profiles')
            .upsert({
                id: currentUserId,
                url_foto_perfil: publicUrl
            });

        if (dbError) throw dbError;

        document.getElementById('profile-photo-header').src = publicUrl;
        uploadBtn.disabled = false;
    } catch (err) {
        console.error('Error en handlePhotoUpload:', err);
        alert('Error al procesar la foto');
    }
}

// ========================================
// GUARDAR PERFIL
// ========================================
async function saveProfile(e) {
    e.preventDefault();

    try {
        const profileData = {
            id: currentUserId,
            nombre_completo: document.getElementById('full-name').value,
            telefono: document.getElementById('phone').value,
            whatsapp: document.getElementById('whatsapp').value,
            nombre_negocio: document.getElementById('business-name').value,
            tipo_negocio: document.getElementById('business-type').value,
            descripcion: document.getElementById('description').value,
            provincia: document.getElementById('location-province').value,
            distrito: document.getElementById('location-district').value
        };

        // Nota: 'direccion' no se guarda desde la API (column-grants, migración 0002).
        // Incluirla provoca 42501 y rechaza todo el upsert.
        const { error } = await supabase
            .from('profiles')
            .upsert(profileData);

        if (error) throw error;

        alert('¡Perfil guardado correctamente!');
        await loadUserProfile();
    } catch (err) {
        console.error('Error al guardar perfil:', err);
        alert('Error al guardar los cambios');
    }
}

// ========================================
// ACTUALIZAR CONTADORES DE CARACTERES
// ========================================
function updateCharCounts() {
    const fields = [
        { id: 'full-name', max: 100 },
        { id: 'phone', max: 20 },
        { id: 'whatsapp', max: 20 },
        { id: 'business-name', max: 100 },
        { id: 'description', max: 500 }
    ];

    fields.forEach(field => {
        const input = document.getElementById(field.id);
        if (input) {
            const count = input.value.length;
            const countEl = document.getElementById(`${field.id}-count`);
            if (countEl) {
                countEl.textContent = count;
            }
        }
    });
}

// ========================================
// CARGAR OPCIONES DE UBICACIÓN
// ========================================
async function loadLocationOptions() {
    const provinceSelect = document.getElementById('location-province');
    if (!provinceSelect) return;

    let databaseProvinces = [];
    try {
        const { data: provinces, error } = await supabase
            .from('provincias')
            .select('*')
            .order('nombre', { ascending: true });

        if (error) throw error;
        databaseProvinces = (provinces || []).map(province => province.nombre).filter(Boolean);
    } catch (err) {
        console.warn('Usando la lista local de provincias:', err);
    }

    const provinceNames = [...new Set([
        ...Object.keys(districtsByProvince),
        ...databaseProvinces
    ])].sort((a, b) => a.localeCompare(b, 'es'));

    provinceSelect.innerHTML = '<option value="">Selecciona provincia</option>';
    provinceNames.forEach(name => {
        provinceSelect.add(new Option(name, name));
    });

    const districtSelect = document.getElementById('location-district');
    if (districtSelect) {
        districtSelect.innerHTML = '<option value="">Selecciona primero una provincia</option>';
        districtSelect.disabled = true;
    }
}

// ========================================
// ACTUALIZAR DISTRITOS
// ========================================
async function updateDistricts(province) {
    const districtSelect = document.getElementById('location-district');
    if (!districtSelect) return;

    districtSelect.innerHTML = '<option value="">Selecciona distrito</option>';
    if (!province) {
        districtSelect.disabled = true;
        return;
    }

    let districtNames = [];
    try {
        const { data: districts, error } = await supabase
            .from('distritos')
            .select('*')
            .eq('provincia', province)
            .order('nombre', { ascending: true });

        if (error) throw error;
        districtNames = (districts || []).map(district => district.nombre).filter(Boolean);
    } catch (err) {
        console.warn(`Usando la lista local de distritos para ${province}:`, err);
    }

    if (!districtNames.length) {
        districtNames = districtsByProvince[province] || [];
    }

    districtSelect.disabled = districtNames.length === 0;
    districtNames.forEach(name => {
        districtSelect.add(new Option(name, name));
    });
}

// ========================================
// INICIALIZAR EVENT LISTENERS
// ========================================
function initializeEventListeners() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Filtros de anuncios
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            currentPage = 1; // al cambiar de filtro se vuelve a la primera página
            loadUserAds();
        });
    });

    // Paginación de anuncios (delegación: los botones se vuelven a crear en cada render)
    const adsPagination = document.getElementById('my-ads-pagination');
    if (adsPagination) {
        adsPagination.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-page]');
            if (!btn || btn.disabled) return;
            currentPage = Number(btn.dataset.page);
            renderAds(allAds);
            const header = document.querySelector('.anuncios-header');
            if (header) header.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }

    // Upload foto
    document.getElementById('upload-photo-btn').addEventListener('click', () => {
        document.getElementById('profile-photo-input').click();
    });

    document.getElementById('profile-photo-input').addEventListener('change', handlePhotoUpload);

    // Contador de caracteres
    const fields = ['full-name', 'phone', 'whatsapp', 'business-name', 'description'];
    fields.forEach(fieldId => {
        const field = document.getElementById(fieldId);
        if (field) {
            field.addEventListener('input', updateCharCounts);
        }
    });

    // Cambio de provincia
    document.getElementById('location-province').addEventListener('change', async (e) => {
        await updateDistricts(e.target.value);
    });

    // Envío del formulario de perfil
    document.getElementById('profile-form').addEventListener('submit', saveProfile);

    // Logout
    document.getElementById('btn-logout').addEventListener('click', async () => {
        await supabase.auth.signOut();
        window.location.href = 'login.html';
    });

    // Reviews subtabs
    document.querySelectorAll('.subtab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchSubtab(btn.dataset.subtab));
    });
}

// ========================================
// FUNCIONES DE RESEÑAS
// ========================================

// Cargar reseñas cuando se abre el tab de reseñas
async function loadReviewsTab() {
    await loadReceivedReviews();
    await loadGivenReviews();
}

// Cargar reseñas recibidas (como vendedor)
async function loadReceivedReviews() {
    try {
        const statsContainer = document.getElementById('seller-stats');
        const reviewsContainer = document.getElementById('received-reviews-list');

        // Cargar estadísticas del vendedor
        const stats = await getSellerReviewStats(currentUserId);
        statsContainer.innerHTML = generateReviewStatsHTML(stats);

        // Cargar reseñas recibidas
        const reviews = await getSellerReviews(currentUserId);

        if (reviews.length === 0) {
            reviewsContainer.innerHTML = `
                <div class="empty-message">
                    <i class="fas fa-star-half-alt"></i>
                    <p>Aún no has recibido reseñas.</p>
                    <p>¡Cuando vendas productos, tus compradores podrán dejarte reseñas!</p>
                </div>
            `;
        } else {
            reviewsContainer.innerHTML = `
                <div class="reviews-list">
                    ${reviews.map(review => generateReviewHTML(review)).join('')}
                </div>
            `;
        }
    } catch (error) {
        console.error('Error cargando reseñas recibidas:', error);
        document.getElementById('received-reviews-list').innerHTML =
            '<p class="error-message">Error al cargar las reseñas. Intenta recargar la página.</p>';
    }
}

// Cargar reseñas dadas (como comprador)
async function loadGivenReviews() {
    try {
        const reviewsContainer = document.getElementById('given-reviews-list');

        // Obtener reseñas que el usuario ha dado
        const { data: reviews, error } = await supabase
            .from('reviews')
            .select(`
                *,
                seller:seller_id (
                    id,
                    nombre_negocio
                )
            `)
            .eq('reviewer_id', currentUserId)
            .order('created_at', { ascending: false });

        if (error) throw error;

        if (reviews.length === 0) {
            reviewsContainer.innerHTML = `
                <div class="empty-message">
                    <i class="fas fa-paper-plane"></i>
                    <p>Aún no has dado reseñas.</p>
                    <p>¡Cuando compres productos, podrás calificar a los vendedores!</p>
                </div>
            `;
        } else {
            // Adaptar el formato para mostrar reseñas dadas
            const formattedReviews = reviews.map(review => ({
                ...review,
                reviewer: {
                    nombre_negocio: 'Tú', // El usuario actual
                    url_foto_perfil: null
                }
            }));

            reviewsContainer.innerHTML = `
                <div class="reviews-list">
                    ${formattedReviews.map(review => `
                        <div class="review-item" data-review-id="${review.id}">
                            <div class="review-header">
                                <div class="reviewer-info">
                                    <div class="reviewer-avatar">
                                        <i class="fas fa-user"></i>
                                    </div>
                                    <div class="reviewer-details">
                                        <div class="reviewer-name">Tú</div>
                                        <div class="review-date">${new Date(review.created_at).toLocaleDateString(window.mcLang === 'en' ? 'en-US' : 'es-ES', {
                                            year: 'numeric',
                                            month: 'long',
                                            day: 'numeric'
                                        })}</div>
                                    </div>
                                </div>
                                <div class="review-rating">
                                    ${Array.from({ length: 5 }, (_, i) =>
                                        `<i class="${i < review.rating ? 'fas' : 'far'} fa-star"></i>`
                                    ).join('')}
                                </div>
                            </div>
                            <div class="review-to-info" style="margin-bottom: 10px; font-size: 0.9em; color: #666;">
                                <i class="fas fa-arrow-right"></i> Para: ${review.seller?.nombre_negocio || 'Vendedor'}
                            </div>
                            ${review.comment ? `<div class="review-comment">${review.comment}</div>` : ''}
                        </div>
                    `).join('')}
                </div>
            `;
        }
    } catch (error) {
        console.error('Error cargando reseñas dadas:', error);
        document.getElementById('given-reviews-list').innerHTML =
            '<p class="error-message">Error al cargar las reseñas. Intenta recargar la página.</p>';
    }
}

// ========================================
// SWITCH ENTRE TABS
// ========================================
function switchTab(tabName) {
    // Actualizar botones activos
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');

    // Actualizar contenido
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.remove('active');
    });
    document.getElementById(`${tabName}-tab`).classList.add('active');

    // Cargar contenido específico del tab
    if (tabName === 'reviews') {
        loadReviewsTab();
    }
}

// ========================================
// SWITCH ENTRE SUBTABS (RESEÑAS)
// ========================================
function switchSubtab(subtabName) {
    // Actualizar botones activos
    document.querySelectorAll('.subtab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    document.querySelector(`[data-subtab="${subtabName}"]`).classList.add('active');

    // Actualizar contenido
    document.querySelectorAll('.subtab-content').forEach(content => {
        content.classList.remove('active');
    });
    document.getElementById(`${subtabName}-reviews`).classList.add('active');
}
