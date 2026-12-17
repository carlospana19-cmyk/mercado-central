// perfil-vendedor-logic.js — FASE 2: página de perfil/tienda del vendedor.
// Mismo origen de datos que la página de detalle: profiles.id = anuncios.user_id.
// El nombre y el teléfono de contacto salen de la tabla `profiles` (la misma que
// usa el detalle para "Carlos Navarro" y su WhatsApp). Sin datos inventados.
import { supabase } from './supabase-client.js';
import { tarjetaAnuncioHTML } from './tarjeta-anuncio.js';
import { COLUMNAS_TARJETA } from './utilidades-ui.js';
import { initializeAllCardLikes } from './likes-logic.js';

// Paginación simple: "Cargar más" a partir de 24 anuncios
import {PAGE_SIZE, publicFields, validSeller, displayName, countText, since} from './seller-public.js'
const params = new URLSearchParams(window.location.search);
const vendedorId = params.get('id');

const avatarEl = document.getElementById('perfil-avatar');
const nombreEl = document.getElementById('perfil-nombre');
const desdeEl = document.getElementById('perfil-desde');
const countEl = document.getElementById('perfil-count');
const whatsappEl = document.getElementById('whatsapp-link');
const phoneEl = document.getElementById('phone-link');
const tituloEl = document.getElementById('perfil-anuncios-titulo');
const gridEl = document.getElementById('perfil-anuncios');
const vacioEl = document.getElementById('perfil-vacio');
const cargarMasEl = document.getElementById('perfil-cargar-mas');

async function contact() {
    // La política de Supabase decide si la sesión puede ver el teléfono.
    const {data:sellerProfile} = await supabase.from('profiles').select('telefono').eq('id',vendedorId).maybeSingle()
        if (sellerProfile?.telefono) {
            const phoneNumber = sellerProfile.telefono.replace(/\D/g, '');
            if (whatsappEl) {
                const message = `Hola! Vi tu anuncio en MercadosCentral.`;
                whatsappEl.href = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
                whatsappEl.target = '_blank';
                whatsappEl.rel = 'noopener noreferrer';
                whatsappEl.style.display = 'flex';
            }
            if (phoneEl) {
                phoneEl.href = `tel:${phoneNumber}`;
                phoneEl.style.display = 'flex';
            }
        }
}

let offset = gridEl?.querySelectorAll('.mc-card').length || 0
const activeAds = () => supabase.from('anuncios')
    .select(COLUMNAS_TARJETA+',imagenes(url_imagen)',{count:'exact'})
    .eq('user_id',vendedorId).eq('activo',true)

async function loadPage() {
    if (cargarMasEl.disabled) return
    cargarMasEl.disabled = true
    try {
        const {data,error,count} = await activeAds()
            .order('fecha_publicacion',{ascending:false}).order('id',{ascending:false})
            .range(offset,offset+PAGE_SIZE-1)
        if (error) throw error
        const ids = new Set([...gridEl.querySelectorAll('.mc-card')].map(el=>el.dataset.adId))
        const next = data.filter(row=>!ids.has(String(row.id)))
        gridEl.insertAdjacentHTML('beforeend',next.map(row=>tarjetaAnuncioHTML(row)).join(''))
        offset += data.length
        const total = count ?? offset
        countEl.textContent = countText(total)
        vacioEl.style.display = total ? 'none' : 'block'
        cargarMasEl.style.display = data.length && offset < total ? 'block':'none'
        cargarMasEl.textContent = 'Cargar más'
        initializeAllCardLikes()
    } catch {
        cargarMasEl.style.display = 'block'
        cargarMasEl.textContent = 'Reintentar carga'
    } finally { cargarMasEl.disabled = false }
}

async function start() {
    if (!gridEl || !validSeller(vendedorId)) return
    cargarMasEl.addEventListener('click',loadPage)
    contact().catch(()=>{})
    if (gridEl.hasAttribute('data-total')) {
        initializeAllCardLikes()
        return
    }
    const {data,error} = await supabase.from('profiles').select(publicFields).eq('id',vendedorId).maybeSingle()
    if (!data || error) {
        nombreEl.textContent = error ? 'No se pudo cargar el perfil' : 'Vendedor no encontrado'
        countEl.textContent = ''
        return
    }
    const name = displayName(data)
    nombreEl.textContent = name
    tituloEl.textContent = 'Anuncios de '+name
    avatarEl.textContent = name.trim().charAt(0).toUpperCase()
    if (data.url_foto_perfil) {
        const img = new Image()
        img.alt = name
        img.src = data.url_foto_perfil
        avatarEl.replaceChildren(img)
        avatarEl.classList.add('con-foto')
    }
    await loadPage()
    const oldest = await supabase.from('anuncios').select('created_at').eq('user_id',vendedorId)
        .eq('activo',true).order('created_at',{ascending:true,nullsFirst:false}).limit(1)
    const date = since(oldest.data?.[0]?.created_at)
    if (date) {
        desdeEl.textContent = date
        desdeEl.style.display = 'block'
    }
}

start()

// --- Navegación de la tarjeta (misma delegación de resultados.html) ---
// Tarjeta completa clicable; el like funciona solo; no navega si está vendida.
if (gridEl) {
    let puntoInicio = null;
    gridEl.addEventListener('pointerdown', (e) => {
        puntoInicio = { x: e.clientX, y: e.clientY };
    }, true);
    gridEl.addEventListener('click', (e) => {
        if (puntoInicio && Math.abs(e.clientX - puntoInicio.x) + Math.abs(e.clientY - puntoInicio.y) > 12) return;
        const btnLike = e.target.closest('.like-btn, .like-button, .btn-like');
        if (btnLike) return;
        const tarjeta = e.target.closest('.mc-card');
        if (tarjeta && !tarjeta.classList.contains('card-sold')) {
            window.location.href = tarjeta.dataset.url || `detalle-producto.html?id=${encodeURIComponent(tarjeta.dataset.adId)}`;
        }
    });
    gridEl.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const tarjeta = e.target.closest('.mc-card');
        if (tarjeta && !tarjeta.classList.contains('card-sold')) {
            e.preventDefault();
            window.location.href = tarjeta.dataset.url || `detalle-producto.html?id=${encodeURIComponent(tarjeta.dataset.adId)}`;
        }
    });
}
