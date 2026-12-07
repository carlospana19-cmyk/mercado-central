// impresiones.js — Registro de impresiones de tarjetas de anuncio.
// Una impresión = tarjeta visible (>= 50 %) durante al menos 1 segundo. No es carga de página.
// Se envían en lote a la RPC registrar_impresiones. Falla en silencio: nunca rompe la página.
// El dedupe (mismo anuncio + sesión en 30 s) lo hace el servidor; aquí NO se repite.
import { supabase } from './supabase-client.js';

const UMBRAL = 0.5;
const RETARDO_MS = 1000;
const LOTE_CADA_MS = 5000;
const LOTE_MAX = 50;
const VISTAS = ['home', 'categoria', 'busqueda', 'detalle_relacionados'];
// Solo tarjetas reales: los botones de like también llevan data-anuncio-id y NO deben contarse.
const SELECTOR_TARJETA = '.mc-card[data-anuncio-id], .elite-banner[data-anuncio-id]';

// ---------- Marca interna: ?interno=1 activa, ?interno=0 desactiva ----------
try {
    const param = new URLSearchParams(window.location.search).get('interno');
    if (param === '1') localStorage.setItem('mc_interno', '1');
    else if (param === '0') localStorage.removeItem('mc_interno');
} catch (e) { /* storage bloqueado: se ignora */ }

function esInterno() {
    try { return localStorage.getItem('mc_interno') === '1'; } catch (e) { return false; }
}

function esBot() {
    return /bot|crawl|spider|HeadlessChrome/i.test(navigator.userAgent || '');
}

const DESACTIVADO = esBot() || typeof IntersectionObserver === 'undefined';

// ---------- Sesión anónima (por pestaña, NO ligada a auth.uid()) ----------
function uuidV4() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    const b = new Uint8Array(16);
    window.crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function sesionId() {
    try {
        let id = sessionStorage.getItem('mc_sesion_id');
        if (!id) {
            id = uuidV4();
            sessionStorage.setItem('mc_sesion_id', id);
        }
        return id;
    } catch (e) {
        return uuidV4();
    }
}

// ---------- Cola por vista y envío en lote ----------
const cola = new Map(); // vista -> number[]
let temporizadorLote = null;

function encolar(vista, id) {
    if (!cola.has(vista)) cola.set(vista, []);
    const lista = cola.get(vista);
    lista.push(id);
    if (lista.length >= LOTE_MAX) enviarVista(vista, false);
    if (!temporizadorLote) {
        temporizadorLote = setInterval(() => enviarTodo(false), LOTE_CADA_MS);
    }
}

function enviarTodo(alSalir) {
    for (const vista of Array.from(cola.keys())) enviarVista(vista, alSalir);
}

function enviarVista(vista, alSalir) {
    const ids = cola.get(vista) || [];
    cola.set(vista, []);
    if (!ids.length || esInterno()) return;
    for (let i = 0; i < ids.length; i += LOTE_MAX) {
        enviarLote(ids.slice(i, i + LOTE_MAX), vista, alSalir);
    }
}

function enviarLote(ids, vista, alSalir) {
    const payload = { p_anuncio_ids: ids, p_vista: vista, p_sesion: sesionId() };
    try {
        if (alSalir) {
            // Página oculta: la petición debe sobrevivir a la pestaña (keepalive).
            // sendBeacon no permite cabeceras (apikey), por eso fetch + keepalive.
            fetch(`${supabase.supabaseUrl}/rest/v1/rpc/registrar_impresiones`, {
                method: 'POST',
                keepalive: true,
                headers: {
                    'Content-Type': 'application/json',
                    apikey: supabase.supabaseKey,
                    Authorization: `Bearer ${supabase.supabaseKey}`
                },
                body: JSON.stringify(payload)
            }).catch(e => console.warn('impresiones (salida):', e && e.message));
            return;
        }
        Promise.resolve(supabase.rpc('registrar_impresiones', payload))
            .then(({ error }) => { if (error) console.warn('impresiones:', error.message); })
            .catch(e => console.warn('impresiones:', e && e.message));
    } catch (e) {
        console.warn('impresiones:', e && e.message);
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') enviarTodo(true);
});

// ---------- Observer ----------
// Un banner elite inactivo está superpuesto con opacity:0: el observer lo da por visible
// aunque nadie lo vea. Solo cuenta si su slide es el activo.
function visibleDeVerdad(el) {
    const slide = el.closest('.elite-banner-slide');
    return !slide || slide.classList.contains('active');
}

const temporizadores = new WeakMap(); // elemento -> timeout
const vistaDe = new WeakMap();        // elemento -> vista
let observer = null;

function crearObserver() {
    return new IntersectionObserver((entradas) => {
        for (const entrada of entradas) {
            const el = entrada.target;
            if (el.dataset.impresionEnviada === '1') continue;

            if (entrada.isIntersecting && entrada.intersectionRatio >= UMBRAL) {
                if (temporizadores.has(el)) continue;
                const intentar = () => {
                    if (el.dataset.impresionEnviada === '1') return;
                    if (!visibleDeVerdad(el)) {
                        // Sigue en pantalla pero oculto (slide inactivo): reintenta.
                        temporizadores.set(el, setTimeout(intentar, RETARDO_MS));
                        return;
                    }
                    temporizadores.delete(el);
                    const id = Number(el.dataset.anuncioId);
                    if (!Number.isFinite(id) || id <= 0) return;
                    el.dataset.impresionEnviada = '1';
                    observer.unobserve(el);
                    encolar(vistaDe.get(el), id);
                };
                temporizadores.set(el, setTimeout(intentar, RETARDO_MS));
            } else if (temporizadores.has(el)) {
                // Salió antes de cumplir el segundo: no cuenta.
                clearTimeout(temporizadores.get(el));
                temporizadores.delete(el);
            }
        }
    }, { threshold: [0, UMBRAL, 1] });
}

/**
 * Observa las tarjetas dentro de `contenedor` (llamar tras cada render).
 * @param {Element|string} contenedor elemento o selector CSS
 * @param {'home'|'categoria'|'busqueda'|'detalle_relacionados'} vista
 */
export function observarImpresiones(contenedor, vista) {
    try {
        if (DESACTIVADO || esInterno()) return;
        if (!VISTAS.includes(vista)) {
            console.warn('impresiones: vista no válida', vista);
            return;
        }
        const raiz = typeof contenedor === 'string' ? document.querySelector(contenedor) : contenedor;
        if (!raiz) return;
        if (!observer) observer = crearObserver();
        raiz.querySelectorAll(SELECTOR_TARJETA).forEach(el => {
            if (el.dataset.impresionEnviada === '1' || vistaDe.has(el)) return;
            vistaDe.set(el, vista);
            observer.observe(el);
        });
    } catch (e) {
        console.warn('impresiones:', e && e.message);
    }
}
