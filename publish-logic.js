// publish-logic.js - VERSIÓN FINAL CON GUARDIÁN DE PUBLICACIÓN

import { supabase } from './supabase-client.js';
import { districtsByProvince } from './config-locations.js';
import { DEFAULT_CATEGORIES } from './config-categories.js';
import { APP_CONFIG } from './AppConfig.js';
import mapsIntegration from './google-maps-integration.js';

// =====================================================
// GUARDIÁN DE PUBLICACIÓN - Validación de Sesión
// =====================================================

let currentUser = null;
let isSessionChecked = false;

// =====================================================
// VARIABLE GLOBAL PARA TOKEN VALIDADO
// =====================================================
let validatedToken = null; // Almacena el token validado exitosamente

// =====================================================
// FUNCIÓN DE RESTRICCIONES POR PLAN
// =====================================================
/**
 * Actualiza las restricciones del formulario según el plan seleccionado
 * Solo el plan DESTACADO puede usar: Video, Redes Sociales y Badge Destacado
 */
function updatePlanRestrictions(plan) {
    console.log('Actualizando restricciones para plan:', plan);
    window.dispatchEvent(new Event('mc-plan-change'));
    
    // =========================================================
    // NUEVO: LIMPIEZA TOTAL DE IMÁGENES AL CAMBIAR DE PLAN
    // =========================================================
    try {
        console.log('Borrando imágenes del plan anterior...');
        
        // 1. Limpiar inputs de archivo (Portada y Galería)
        const fileInputs = document.querySelectorAll('input[type="file"]');
        fileInputs.forEach(input => input.value = '');

        // 2. Limpiar previsualización de la Portada
        const coverPreviews = document.querySelectorAll('.main-cover-preview, #cover-preview');
        coverPreviews.forEach(preview => {
            // Restaurar el HTML original del botón de subir portada
            preview.innerHTML = '<div class="upload-placeholder"><i class="fas fa-camera"></i><span>Añadir Portada</span></div>';
            preview.style.backgroundImage = 'none'; // Por si la imagen se puso como fondo
        });

        // 3. Limpiar las miniaturas de la galería
        // Buscamos los contenedores de fotos y eliminamos las imágenes subidas
        const photoContainers = document.querySelectorAll('.photo-uploader-box .photo-preview, #photo-grid .thumbnail, .fotos-container img');
        photoContainers.forEach(photo => photo.remove());

        // 4. Resetear arrays globales si existen (importante para la lógica de límites)
        if (window.uploadedPhotosArray) window.uploadedPhotosArray = [];
        if (window.coverPhotoFile) window.coverPhotoFile = null;
        
    } catch (error) {
        console.error('Error al limpiar las imágenes:', error);
    }
    // =========================================================

    const isDestacado = plan === 'destacado';
    
    // Usar setTimeout para asegurar que el DOM del paso 2 está listo
    setTimeout(() => {
        const videoField = document.querySelector('.plan-video-feature');
        const redesField = document.querySelector('.plan-top-feature');
        const badgeField = document.querySelector('.plan-destacado-feature');
        
        console.log('Elementos encontrados:', { videoField, redesField, badgeField });
        
        if (videoField) {
            const input = videoField.querySelector('input[type="text"]');
            if (isDestacado) {
                videoField.style.opacity = '1';
                videoField.style.filter = 'none';
                videoField.style.pointerEvents = 'auto';
                if (input) input.disabled = false;
            } else {
                videoField.style.opacity = '0.4';
                videoField.style.filter = 'blur(1px) grayscale(100%)';
                videoField.style.pointerEvents = 'none';
                if (input) { input.disabled = true; input.value = ''; }
            }
        }
        
        if (redesField) {
            const checkbox = redesField.querySelector('input[type="checkbox"]');
            if (isDestacado) {
                redesField.style.opacity = '1';
                redesField.style.filter = 'none';
                redesField.style.pointerEvents = 'auto';
                if (checkbox) checkbox.disabled = false;
            } else {
                redesField.style.opacity = '0.4';
                redesField.style.filter = 'blur(1px) grayscale(100%)';
                redesField.style.pointerEvents = 'none';
                if (checkbox) { checkbox.disabled = true; checkbox.checked = false; }
            }
        }
        
        if (badgeField) {
            const checkbox = badgeField.querySelector('input[type="checkbox"]');
            if (isDestacado) {
                badgeField.style.opacity = '1';
                badgeField.style.filter = 'none';
                badgeField.style.pointerEvents = 'auto';
                if (checkbox) checkbox.disabled = false;
            } else {
                badgeField.style.opacity = '0.4';
                badgeField.style.filter = 'blur(1px) grayscale(100%)';
                badgeField.style.pointerEvents = 'none';
                if (checkbox) { checkbox.disabled = true; checkbox.checked = false; }
            }
        }
    }, 100);
}

// =====================================================
// FUNCIÓN PARA MARCAR TOKEN COMO USADO (solo después de guardar anuncio)
// =====================================================
/**
 * @deprecated desde 2026-12-05. El token se canjea con la RPC canjear_token_anuncio
 * sobre el anuncio ya creado; la RPC consume el token. No volver a usar: estos calculos
 * en cliente fueron la causa del bug de featured_until nulo (anuncios 225/228/229/230).
 */
async function markTokenAsUsed(tokenData) {
    if (!tokenData || !tokenData.id) {
        console.log('No hay token para marcar como usado');
        return { success: true, message: 'Sin token que marcar' };
    }
    
       try {
        const { error: tokenUpdateError } = await supabase
            .rpc('marcar_token_usado', { p_token_id: tokenData.id });

        if (tokenUpdateError) {
            console.error('Error marcando token como usado:', tokenUpdateError);
            return { success: false, error: tokenUpdateError };
        }
        console.log('Token marcado como usado tras guardar anuncio');
        return { success: true };
    } catch (error) {
        console.error('Error en markTokenAsUsed:', error);
        return { success: false, error };
    }
}

// Exponer al window para acceso desde form-logic.js
window.markTokenAsUsed = markTokenAsUsed;

// =====================================================
// FUNCIÓN PARA OBTENER Y SETEAR pendingTokenData EN WINDOW
// =====================================================
function setPendingTokenData(data) {
    window.pendingTokenData = data;
    window.dispatchEvent(new Event('mc-plan-change'));
    console.log('pendingTokenData actualizado en window:', window.pendingTokenData);
}
window.setPendingTokenData = setPendingTokenData;

function getPendingTokenData() {
    return window.pendingTokenData;
}
window.getPendingTokenData = getPendingTokenData;

// =====================================================
// HELPERS DE VIGENCIA DEL TOKEN (featured_until / plan_priority / cortesía)
// =====================================================
const TOKEN_PLAN_PRIORITY = { premium: 4, destacado: 3, basico: 2 };
const MS_DIA_TOKEN = 86400000;

function normalizeTokenPlan(plan) {
    const p = String(plan || '').toLowerCase().trim();
    return p === 'top' ? 'destacado' : p;
}

/**
 * featured_until = el MAYOR entre la fecha ya existente del anuncio y ahora,
 * más los días del token. Nunca acorta un plan vigente.
 */
/**
 * @deprecated desde 2026-12-05. El servidor calcula la fecha (RPC canjear_token_anuncio).
 * No volver a usar: estos calculos en cliente fueron la causa del bug de
 * featured_until nulo (anuncios 225/228/229/230).
 */
function calcFeaturedUntil(currentFeaturedUntil, diasToken) {
    const base = currentFeaturedUntil ? new Date(currentFeaturedUntil).getTime() : 0;
    const hasta = new Date(Math.max(base, Date.now()) + diasToken * MS_DIA_TOKEN);
    return hasta.toISOString();
}

/**
 * Deja la cortesía ligada al anuncio con fecha_fin = featured_until.
 * Actualiza la cortesía indicada (o la existente del anuncio); si no hay, inserta.
 */
/**
 * @deprecated desde 2026-12-05. La RPC canjear_token_anuncio escribe cortesias_aplicadas.
 * No volver a usar: estos calculos en cliente fueron la causa del bug de
 * featured_until nulo (anuncios 225/228/229/230).
 */
async function syncCortesiaConAnuncio({ userId, adId, plan, fechaFin, cortesiaId }) {
    const payload = { anuncio_id: adId, plan_tipo: plan, fecha_fin: fechaFin, activo: true };
    try {
        if (cortesiaId) {
            const { data, error } = await supabase
                .from('cortesias_aplicadas').update(payload).eq('id', cortesiaId).select('id');
            if (!error && data && data.length) return { success: true };
            if (error) console.warn('No se pudo actualizar la cortesía por id:', error);
        }

        const { data: existentes } = await supabase
            .from('cortesias_aplicadas')
            .select('id')
            .eq('anuncio_id', adId)
            .eq('metodo', 'token')
            .order('created_at', { ascending: false })
            .limit(1);

        if (existentes && existentes.length) {
            const { error } = await supabase
                .from('cortesias_aplicadas').update(payload).eq('id', existentes[0].id);
            if (error) throw error;
            return { success: true };
        }

        const { error } = await supabase
            .from('cortesias_aplicadas')
            .insert([{ user_id: userId, metodo: 'token', ...payload }]);
        if (error) throw error;
        return { success: true };
    } catch (error) {
        console.error('Error sincronizando cortesía con el anuncio:', error);
        return { success: false, error };
    }
}

/**
 * Recarga el anuncio desde la base (nunca confiar en el estado local tras un canje).
 * Solo columnas necesarias; no incluye datos de contacto.
 */
async function recargarAnuncio(anuncioId) {
    const { data, error } = await supabase
        .from('anuncios')
        .select('id, selected_plan, featured_plan, plan_priority, featured_until')
        .eq('id', Number(anuncioId))
        .single();
    if (error) {
        console.warn('No se pudo recargar el anuncio tras el canje:', error.message);
        return null;
    }
    return data;
}

/**
 * Canjea un token de destacado sobre un anuncio existente vía RPC canjear_token_anuncio.
 * Toda la validación ocurre en servidor; el cliente NO escribe en `anuncios`
 * (fn_anuncios_blindaje revierte esas columnas). No calcula fechas en el navegador.
 * @param {string} codigoRaw
 * @param {number|string} anuncioId
 * @returns {Promise<{ok:boolean, motivo:string, plan?:string, dias?:number, featured_hasta?:string, fecha?:string, anuncio?:object}>}
 * @deprecated como flujo de publicar: sólo útil cuando exista el panel del anunciante
 * (tarea 7). Publicar con token canjea desde form-logic.js. No "arreglar": no está rota.
 */
async function applyTokenToExistingAd(codigoRaw, anuncioId) {
    const codigo = String(codigoRaw ?? '').trim().toUpperCase();
    if (!codigo) return { ok: false, motivo: 'token_invalido' };

    const { data, error } = await supabase.rpc('canjear_token_anuncio', {
        p_codigo: codigo,
        p_anuncio_id: Number(anuncioId)
    });

    if (error) {
        console.error('canje falló:', error.message);
        return { ok: false, motivo: 'error_red' };
    }

    if (data?.ok === true) {
        const anuncio = await recargarAnuncio(anuncioId); // desde la base, NO estado local
        return { ...data, anuncio };
    }
    return data || { ok: false, motivo: 'error_red' };
}

/**
 * Mensaje en español para el usuario según el resultado del canje.
 * Solo devuelve texto de éxito si resultado.ok === true.
 */
function mensajeCanjeToken(resultado) {
    if (resultado && resultado.ok === true) {
        return `Código aplicado. Tu anuncio queda destacado hasta ${resultado.featured_hasta}.`;
    }
    const motivo = resultado && resultado.motivo;
    const mensajes = {
        sin_sesion: 'Inicia sesión para aplicar el código.',
        token_invalido: 'Ese código no existe o ya fue usado. Revisa el número.',
        token_expirado: `Ese código venció el ${(resultado && resultado.fecha) || 'día indicado'}. Pídenos uno nuevo.`,
        token_ajeno: 'Ese código ya está asignado a otra cuenta.',
        anuncio_ajeno: 'Ese anuncio no es de tu cuenta.',
        plan_no_aplicable: 'Tu anuncio ya tiene un plan igual o mejor.',
        plan_desconocido: 'Ese código no es válido para este tipo de anuncio. Escríbenos.',
        error_red: 'No pudimos conectar. Intenta de nuevo en un momento.'
    };
    return mensajes[motivo] || mensajes.error_red;
}

window.mcTokens = {
    PLAN_PRIORITY: TOKEN_PLAN_PRIORITY,
    calcFeaturedUntil,
    syncCortesiaConAnuncio,
    applyTokenToExistingAd,
    mensajeCanjeToken
};
window.applyTokenToExistingAd = applyTokenToExistingAd;

// Exportar para uso interno (módulo)
export { markTokenAsUsed, validatedToken };

// =====================================================
// FUNCIÓN DE VALIDACIÓN DE TOKEN PROMOCIONAL
// =====================================================

/**
 * Valida un token promocional contra la tabla plan_tokens en Supabase
 * @param {string} tokenCode - El código del token a validar
 * @param {string} selectedPlan - El plan que el usuario quiere activar
 * @returns {Object} - Resultado de la validación {success, message, tokenData}
 */
async function validatePromoToken(tokenCode, selectedPlan) {
    const cleanToken = tokenCode.trim();
    console.log(`🔎 Validando token vía RPC: "${cleanToken}" para plan: ${selectedPlan}`);

    try {
        // ✅ Validación vía RPC — el inventario ya no es legible por el cliente
        const { data: result, error } = await supabase
            .rpc('validar_token', { p_codigo: cleanToken });

        if (error) throw error;

        if (!result || !result.success) {
            console.log("❌ Token no encontrado en la base de datos.");
            return { success: false, message: '❌ Token inválido o ya utilizado.' };
        }

        const tokenData = {
            id: result.id,
            plan_tipo: result.plan_tipo,
            duracion_dias: result.duracion_dias
        };

        const planNormalizado = tokenData.plan_tipo.toLowerCase() === 'top' ? 'destacado' : tokenData.plan_tipo.toLowerCase();
        const planSeleccionado = selectedPlan.toLowerCase();

        if (planNormalizado === planSeleccionado) {
            console.log("✅ Token validado con éxito!");
            return { success: true, tokenData: tokenData };
        } else {
            return { success: false, message: `Este token es para el plan ${tokenData.plan_tipo}` };
        }
    } catch (err) {
        console.error("❌ Error en la validación:", err);
        return { success: false, message: 'Error de conexión con la base de datos.' };
    }
}

/**
 * Aplica el token validado: crea el registro en cortesias_aplicadas
 * NOTA: El token NO se marca como usado aquí. Se marca después de guardar el anuncio.
 * @param {Object} tokenData - Datos del token validado
 * @param {string} userId - ID del usuario
 * @param {string} selectedPlan - Plan seleccionado
 * @returns {Object} - Resultado de la operación {success, message}
 */
/**
 * @deprecated desde 2026-12-05. El token se canjea con la RPC canjear_token_anuncio
 * sobre el anuncio ya creado. Esta función ya sólo transporta el código
 * (pendingTokenData.codigo) hacia form-logic.js. No volver a usar: estos calculos
 * en cliente fueron la causa del bug de featured_until nulo (anuncios 225/228/229/230).
 */
async function applyValidatedToken(tokenData, userId, selectedPlan, codigoToken) {
    try {
        // 1. Determinar la fecha de inicio y fin del plan
        const startDate = new Date();
        const durationDays = tokenData.duracion_dias || 30;
        const endDate = new Date();
        endDate.setDate(endDate.getDate() + durationDays);
        
        // 2. Crear el registro en cortesias_aplicadas
        const { data, error } = await supabase
            .from('cortesias_aplicadas')
            .insert([
                {
                    user_id: userId,
                    plan_tipo: selectedPlan,
                    metodo: 'token',
                    activo: true,
                    fecha_fin: endDate.toISOString()
                }
            ])
            .select();

        if (error) {
            console.error('❌ Error al crear cortesía:', error);
            return { success: false, message: 'Error al aplicar el token.' };
        }
        
        // 3. Guardar datos del token PENDIENTE (NO marcar como usado aún)
        // Se marcará como usado SOLO después de que el anuncio se guarde exitosamente
        setPendingTokenData({
            id: tokenData.id,
            codigo: String(codigoToken ?? '').trim().toUpperCase(),
            usuario_id: userId,
            plan: normalizeTokenPlan(tokenData.plan_tipo || selectedPlan),
            dias: Number(tokenData.duracion_dias) || durationDays,
            cortesia: data ? data[0] : null
        });
        
        console.log('Token aplicado (pendiente de confirmar). Se marcara como usado despues de guardar el anuncio.');
        
        return { 
            success: true, 
            message: '✅ Token aplicado. Tu plan está activo. El token se confirmará al publicar.',
            cortesia: data
        };
        
    } catch (error) {
        console.error('❌ Error aplicando token:', error);
        return { success: false, message: '❌ Error al aplicar el token. Por favor, contacta al administrador.' };
    }
}

/**
 * Muestra el mensaje de estado del token en la tarjeta específica
 */
function showTokenMessageInCard(message, isSuccess = false, planType) {
    const messageEl = document.querySelector(`.plan-token-message[data-plan="${planType}"]`);
    if (!messageEl) return;
    
    messageEl.textContent = message;
    messageEl.style.display = 'block';
    messageEl.style.background = isSuccess ? 'linear-gradient(135deg, #d4edda 0%, #c3e6cb 100%)' : 'linear-gradient(135deg, #f8d7da 0%, #f5c6cb 100%)';
    messageEl.style.color = isSuccess ? '#155724' : '#721c24';
    messageEl.style.border = isSuccess ? '1px solid #c3e6cb' : '1px solid #f5c6cb';
}

/**
 * Verifica si hay un usuario autenticado antes de permitir publicar
 * Muestra modal de login si no hay sesión
 */
async function checkPublishSession() {
    try {
        const { data: { session }, error } = await supabase.auth.getSession();
        
        if (error) {
            console.error('Error verificando sesión:', error);
            showLoginRequiredModal();
            return null;
        }
        
        if (!session || !session.user) {
            console.log('No hay sesión activa');
            showLoginRequiredModal();
            return null;
        }
        
        currentUser = session.user;
        isSessionChecked = true;
        console.log('Usuario autenticado:', currentUser.email);
        return currentUser;
        
    } catch (error) {
        console.error('Error en checkPublishSession:', error);
        showLoginRequiredModal();
        return null;
    }
}

/**
 * Muestra un modal elegante pidiendo iniciar sesión
 */
function showLoginRequiredModal() {
    // Crear overlay del modal
    const modalOverlay = document.createElement('div');
    modalOverlay.id = 'login-required-modal';
    modalOverlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.7);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 10000;
        opacity: 0;
        transition: opacity 0.3s ease;
    `;
    
    // Contenido del modal
    modalOverlay.innerHTML = `
        <div class="login-required-content" style="
            background: white;
            border-radius: 16px;
            padding: 40px;
            max-width: 450px;
            width: 90%;
            text-align: center;
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
            transform: scale(0.9);
            transition: transform 0.3s ease;
        ">
            <div style="
                width: 80px;
                height: 80px;
                background: linear-gradient(135deg, #122129, #2A3B45);
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                margin: 0 auto 24px;
            ">
                <i class="fas fa-user-lock" style="font-size: 36px; color: white;"></i>
            </div>
            <h2 style="
                font-size: 24px;
                color: #333;
                margin-bottom: 12px;
                font-family: 'Poppins', sans-serif;
            ">¡Ups! Necesitas iniciar sesión</h2>
            <p style="
                font-size: 16px;
                color: #666;
                margin-bottom: 28px;
                line-height: 1.6;
            ">Para publicar tu anuncio, primero debes iniciar sesión en tu cuenta. Es rápido y seguro.</p>
            <div style="display: flex; gap: 12px; justify-content: center; flex-wrap: wrap;">
                <button id="go-to-login" style="
                    background: #1F2937;
                    color: white;
                    border: none;
                    padding: 14px 32px;
                    border-radius: 8px;
                    font-size: 16px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: transform 0.2s, box-shadow 0.2s;
                ">
                    <i class="fas fa-sign-in-alt"></i> Iniciar Sesión
                </button>
                <button id="go-to-register" style="
                    background: white;
                    color: #1F2937;
                    border: 2px solid #E5E7EB;
                    padding: 12px 28px;
                    border-radius: 8px;
                    font-size: 16px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: background 0.2s;
                ">
                    <i class="fas fa-user-plus"></i> Registrarme
                </button>
            </div>
            <button id="close-login-modal" style="
                position: absolute;
                top: 16px;
                right: 16px;
                background: none;
                border: none;
                font-size: 24px;
                color: #999;
                cursor: pointer;
            ">×</button>
        </div>
    `;
    
    document.body.appendChild(modalOverlay);
    
    // Animar entrada
    setTimeout(() => {
        modalOverlay.style.opacity = '1';
        modalOverlay.querySelector('.login-required-content').style.transform = 'scale(1)';
    }, 10);
    
    // Event listeners
    const loginBtn = modalOverlay.querySelector('#go-to-login');
    const registerBtn = modalOverlay.querySelector('#go-to-register');
    const closeBtn = modalOverlay.querySelector('#close-login-modal');
    
    // Guardar URL actual para regresar después del login
    const currentUrl = window.location.href;
    
    loginBtn.addEventListener('click', () => {
        window.location.href = `login.html?redirect=${encodeURIComponent(currentUrl)}`;
    });
    
    registerBtn.addEventListener('click', () => {
        window.location.href = `registro.html?redirect=${encodeURIComponent(currentUrl)}`;
    });
    
    closeBtn.addEventListener('click', () => {
        modalOverlay.style.opacity = '0';
        modalOverlay.querySelector('.login-required-content').style.transform = 'scale(0.9)';
        setTimeout(() => modalOverlay.remove(), 300);
    });
    
    // Cerrar al hacer clic fuera
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) {
            closeBtn.click();
        }
    });
}

/**
 * Deshabilita el formulario si no hay sesión
 */
function disableFormForGuests() {
    document.getElementById('ad-form')?.setAttribute('inert','');
    const publishButton = document.getElementById('ad-form')?.querySelector('button[type="submit"]');
    if (publishButton) {
        publishButton.disabled = true;
        publishButton.style.opacity = '0.5';
        publishButton.style.cursor = 'not-allowed';
        publishButton.title = 'Inicia sesión para publicar';
    }
}

/**
 * Habilita el formulario cuando hay sesión válida
 */
function enableFormForUsers() {
    document.getElementById('ad-form')?.removeAttribute('inert');
    const publishButton = document.getElementById('ad-form')?.querySelector('button[type="submit"]');
    if (publishButton) {
        publishButton.disabled = false;
        publishButton.style.opacity = '1';
        publishButton.style.cursor = 'pointer';
        publishButton.title = '';
    }
}

// =====================================================
// FIN GUARDIÁN DE PUBLICACIÓN
// =====================================================

// VALIDAR CANTIDAD DE FOTOS
function validateImageCount(plan) {
    const selectedPlan = plan || 'free';
    const limit = APP_CONFIG.PLAN_LIMITS[selectedPlan].maxFotos;
    const currentImages = document.querySelectorAll('.image-preview').length;
    
    if (currentImages >= limit) {
        alert(`El plan ${selectedPlan.toUpperCase()} permite máximo ${limit} fotos`);
        return false;
    }
    return true;
}

export async function initializePublishPage() {
    // === VERIFICAR SI VIENE DEL PAGO (step=2) ===
    const urlParams = new URLSearchParams(window.location.search);
    const stepParam = urlParams.get('step');
    const paymentConfirmed = sessionStorage.getItem('paymentConfirmed');
    
    // Si viene del pago con step=2, navegar directamente al paso 2
    if (stepParam === '2' && paymentConfirmed) {
        console.log('Llegando desde pago confirmado, navegando al paso 2...');
        
        // Verificar si hay un plan seleccionado guardado
        const savedPlan = sessionStorage.getItem('selectedPlan');
        if (savedPlan) {
            // Seleccionar el radio button del plan
            const planRadio = document.querySelector('input[name="plan"][value="' + savedPlan + '"]');
            if (planRadio) {
                planRadio.checked = true;
            }
            // Aplicar restricciones según el plan guardado
            setTimeout(() => {
                updatePlanRestrictions(savedPlan);
            }, 100);
        }
    }
    
    const form = document.getElementById('ad-form');
    if (!form) return;
    
    // Si viene del pago, navegar al paso 2 despues de un pequeno delay
    if (stepParam === '2' && paymentConfirmed) {
        setTimeout(() => {
            navigateToStep(2);
            // Limpiar el flag de pago confirmado
            sessionStorage.removeItem('paymentConfirmed');
        }, 100);
    }
    if (!form) return;
    
    // =====================================================
    // VERIFICACIÓN DE SESIÓN AL CARGAR LA PÁGINA
    // =====================================================
    const user = await checkPublishSession();
    
    if (!user) {
        // No hay sesión - deshabilitar formulario
        disableFormForGuests();
        // El modal ya se mostró en checkPublishSession
    } else {
        // Hay sesión - habilitar formulario
        enableFormForUsers();
    }
    
    // Escuchar cambios de autenticación
    supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' && session) {
            currentUser = session.user;
            isSessionChecked = true;
            enableFormForUsers();
            // Cerrar modal si está abierto
            const modal = document.getElementById('login-required-modal');
            if (modal) modal.remove();
        } else if (event === 'SIGNED_OUT') {
            currentUser = null;
            isSessionChecked = false;
            disableFormForGuests();
            showLoginRequiredModal();
        }
    });
    // =====================================================

    // --- ELEMENTOS DEL DOM ---
    const allSteps = form.querySelectorAll('.form-section');
    const progressSteps = document.querySelectorAll('.step');
    
    // Selectores de categoría (Paso 1 y Paso 4)
    const categorySelect = document.getElementById('categoria');
    const categorySelectStep4 = document.getElementById('categoria-step4');
    const subcategoryGroup = document.getElementById('subcategory-group');
    const subcategoryGroupStep4 = document.getElementById('subcategory-group-step4');
    const subcategorySelect = document.getElementById('subcategoria');
    const subcategorySelectStep4 = document.getElementById('subcategoria-step4');
    
    // Selectores de ubicación (Paso 2 y Paso 4)
    const provinceSelect = document.getElementById('province');
    const provinceSelectStep4 = document.getElementById('province-step4');
    const districtGroup = document.getElementById('district-group');
    const districtGroupStep4 = document.getElementById('district-group-step4');
    const districtSelect = document.getElementById('district');
    const districtSelectStep4 = document.getElementById('district-step4');
    
    const vehicleDetails = document.getElementById('vehicle-details');
    const realestateDetails = document.getElementById('realestate-details');
    const electronicsDetails = document.getElementById('electronics-details');
    const electronicsFields = document.getElementById('electronics-fields');
    const homeFurnitureDetails = document.getElementById('home-furniture-details');
    const fashionDetails = document.getElementById('fashion-details');
    const fashionFields = document.getElementById('fashion-fields');
    const sportsDetails = document.getElementById('sports-details');
    const sportsFields = document.getElementById('sports-fields');
    const petsDetails = document.getElementById('pets-details');
    const petsFields = document.getElementById('pets-fields');
    const servicesDetails = document.getElementById('services-details');
    const servicesFields = document.getElementById('services-fields');
    const businessDetails = document.getElementById('business-details');
    const businessFields = document.getElementById('business-fields');
    const communityDetails = document.getElementById('community-details');
    const communityFields = document.getElementById('community-fields');
    const vehicleFields = document.getElementById('vehicle-fields');
    const realestateFields = document.getElementById('realestate-fields');
    const homeFurnitureFields = document.getElementById('home-furniture-fields');
    const coverImageInput = document.getElementById('cover-image-input');
    const coverImageName = document.getElementById('cover-image-name');
    const galleryDropArea = document.getElementById('gallery-drop-area');
    const galleryImagesInput = document.getElementById('gallery-images-input');
    const galleryPreviewContainer = document.getElementById('gallery-preview-container');
    const contactName = document.getElementById('contact-name');
    const contactEmail = document.getElementById('contact-email');
    const nextBtns = form.querySelectorAll('.next-btn'); // Botones de siguiente en otros pasos
    const backBtns = form.querySelectorAll('.back-btn');
    
    // Manejador para botones "Atrás" - Refresh completo de la página
    backBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            // Forzar refresh completo de la página para limpiar toda la memoria
            location.reload();
        });
    });

    let allCategories = [];
    let selectedMainCategory = '';
    let selectedSubcategory = '';
    let userInfo = null;

    // --- CARGAR CATEGORÍAS ---
    await loadAllCategories();
    
    // --- CONTADORES DE CARACTERES EN TIEMPO REAL ---
    // Límite estricto de 60 caracteres para el título
    const TITLE_MAX_LENGTH = 60;
    const DESCRIPTION_MAX_LENGTH = 1000;
    
    const titleInput = document.getElementById('title');
    const descriptionInput = document.getElementById('description');

    if (titleInput) {
        // Establecer límite físico en el input
        titleInput.maxLength = TITLE_MAX_LENGTH;
        
        titleInput.addEventListener('input', () => {
            let text = titleInput.value;
            // Bloqueo de pegado: cortar si excede 60 caracteres
            if (text.length > TITLE_MAX_LENGTH) {
                text = text.substring(0, TITLE_MAX_LENGTH);
                titleInput.value = text;
            }
            const count = text.length;
            const charCountElement = titleInput.parentElement.querySelector('.char-count');
            if (charCountElement) {
                charCountElement.textContent = `(${count}/${TITLE_MAX_LENGTH})`;
            }
        });
        
        // También validar al pegar
        titleInput.addEventListener('paste', (e) => {
            e.preventDefault();
            const pastedText = (e.clipboardData || window.clipboardData).getData('text');
            const currentText = titleInput.value;
            const newLength = currentText.length + pastedText.length;
            
            if (newLength <= TITLE_MAX_LENGTH) {
                titleInput.value = currentText + pastedText;
            } else {
                const remainingChars = TITLE_MAX_LENGTH - currentText.length;
                titleInput.value = currentText + pastedText.substring(0, remainingChars);
            }
            // Disparar evento input para actualizar contador
            titleInput.dispatchEvent(new Event('input'));
        });
    }

    if (descriptionInput) {
        // Establecer límite físico en el input
        descriptionInput.maxLength = DESCRIPTION_MAX_LENGTH;
        
        descriptionInput.addEventListener('input', () => {
            const count = descriptionInput.value.length;
            const charCountElement = descriptionInput.parentElement.querySelector('.char-count');
            if (charCountElement) {
                charCountElement.textContent = `(${count}/${DESCRIPTION_MAX_LENGTH})`;
            }
        });
    }

    // ✅ districtsByProvince importada desde config-locations.js

    // --- CONFIGURACIÓN GENÉRICA DE CAMPOS POR CATEGORÍA ---
    const categoryFieldConfigs = {
        'electrónica': {
            'Celulares y Teléfonos': {
                'marca': { type: 'text', placeholder: 'Ej: Samsung' },
                'modelo': { type: 'text', placeholder: 'Ej: Galaxy S21' },
                'almacenamiento': { type: 'number', placeholder: 'Ej: 128' },
                'memoria_ram': { type: 'number', placeholder: 'Ej: 8' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Como Nuevo', 'Usado - Bueno', 'Usado - Aceptable', 'Para Repuestos'] }
            },
            'Computadoras': {
                'tipo_computadora': { type: 'select', options: ['Laptop', 'Escritorio'] },
                'marca': { type: 'text', placeholder: 'Ej: Dell' },
                'procesador': { type: 'text', placeholder: 'Ej: Intel i5' },
                'memoria_ram': { type: 'number', placeholder: 'Ej: 16' },
                'almacenamiento': { type: 'number', placeholder: 'Ej: 512' },
                'tamano_pantalla': { type: 'number', placeholder: 'Ej: 15.6' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Como Nuevo', 'Usado - Bueno', 'Usado - Aceptable', 'Para Repuestos'] }
            },
            'Consolas y Videojuegos': {
                'plataforma': { type: 'select', options: ['PlayStation', 'Xbox', 'Nintendo', 'PC', 'Otra'] },
                'modelo': { type: 'text', placeholder: 'Ej: PlayStation 5' },
                'almacenamiento': { type: 'number', placeholder: 'Ej: 500' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Como Nuevo', 'Usado - Bueno', 'Usado - Aceptable', 'Para Repuestos'] }
            },
            'Audio y Video': {
                'tipo_articulo': { type: 'text', placeholder: 'Ej: Altavoz' },
                'marca': { type: 'text', placeholder: 'Ej: Sony' },
                'modelo': { type: 'text', placeholder: 'Ej: WH-1000XM4' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Como Nuevo', 'Usado - Bueno', 'Usado - Aceptable', 'Para Repuestos'] }
            },
            'Fotografía': {
                'tipo_equipo': { type: 'select', options: ['Cámara Digital', 'Cámara Réflex', 'Cámara Mirrorless', 'Lente', 'Flash', 'Trípode', 'Estabilizador', 'Drone con Cámara', 'Accesorios', 'Otro'] },
                'marca': { type: 'text', placeholder: 'Ej: Canon' },
                'modelo': { type: 'text', placeholder: 'Ej: EOS R5' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Como Nuevo', 'Usado - Bueno', 'Usado - Aceptable', 'Para Repuestos'] }
            }
        },
        'hogar y muebles': {
            'Artículos de Cocina': {
                'tipo_articulo': { type: 'select', options: ['Utensilios', 'Vajilla', 'Ollas y Sartenes', 'Cuchillería', 'Otro'] },
                'material': { type: 'text', placeholder: 'Ej: Acero inoxidable' },
                'marca': { type: 'text', placeholder: 'Ej: Oster' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Excelente', 'Usado - Bueno', 'Para Restaurar'] }
            },
            'Decoración': {
                'tipo_decoracion': { type: 'select', options: ['Cuadro', 'Espejo', 'Lámpara', 'Alfombra', 'Cortina', 'Otro'] },
                'material': { type: 'text', placeholder: 'Ej: Madera' },
                'color': { type: 'text', placeholder: 'Ej: Blanco' },
                'dimensiones': { type: 'text', placeholder: 'Ej: 120x80x75 cm' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Excelente', 'Usado - Bueno', 'Para Restaurar'] }
            },
            'Electrodomésticos': {
                'tipo_electrodomestico': { type: 'select', options: ['Refrigerador', 'Lavadora', 'Microondas', 'Estufa', 'Licuadora', 'Aspiradora', 'Otro'] },
                'marca': { type: 'text', placeholder: 'Ej: LG' },
                'modelo': { type: 'text', placeholder: 'Ej: WM3488HW' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Excelente', 'Usado - Bueno', 'Para Restaurar'] }
            },
            'Jardín y Exterior': {
                'tipo_articulo': { type: 'select', options: ['Herramientas de Jardín', 'Muebles de Jardín', 'Plantas y Macetas', 'Parrillas', 'Iluminación Exterior', 'Otro'] },
                'material': { type: 'text', placeholder: 'Ej: Metal' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Excelente', 'Usado - Bueno', 'Para Restaurar'] }
            },
            'Muebles': {
                'tipo_mueble': { type: 'select', options: ['Sofá', 'Mesa', 'Silla', 'Estantería', 'Cama', 'Cómoda', 'Armario', 'Otro'] },
                'material': { type: 'text', placeholder: 'Ej: Madera' },
                'color': { type: 'text', placeholder: 'Ej: Marrón' },
                'dimensiones': { type: 'text', placeholder: 'Ej: 200x90x80 cm' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Excelente', 'Usado - Bueno', 'Para Restaurar'] }
            }
        },
        'moda y belleza': {
            'Ropa de Mujer': {
                'tipo_prenda': { type: 'select', options: ['Camisa', 'Pantalón', 'Vestido', 'Falda', 'Blusa', 'Chaqueta', 'Sudadera', 'Short', 'Otro'] },
                'talla': { type: 'select', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
                'marca': { type: 'text', placeholder: 'Ej: Zara' },
                'color': { type: 'text', placeholder: 'Ej: Negro' },
                'condicion': { type: 'select', options: ['Nuevo con Etiqueta', 'Nuevo sin Etiqueta', 'Poco Uso', 'Usado', 'Excelente Estado'] }
            },
            'Ropa de Hombre': {
                'tipo_prenda': { type: 'select', options: ['Camisa', 'Pantalón', 'Vestido', 'Falda', 'Blusa', 'Chaqueta', 'Sudadera', 'Short', 'Otro'] },
                'talla': { type: 'select', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
                'marca': { type: 'text', placeholder: 'Ej: Levi\'s' },
                'color': { type: 'text', placeholder: 'Ej: Azul' },
                'condicion': { type: 'select', options: ['Nuevo con Etiqueta', 'Nuevo sin Etiqueta', 'Poco Uso', 'Usado', 'Excelente Estado'] }
            },
            'Ropa de Niños': {
                'tipo_prenda': { type: 'select', options: ['Camisa', 'Pantalón', 'Vestido', 'Falda', 'Blusa', 'Chaqueta', 'Sudadera', 'Short', 'Otro'] },
                'talla': { type: 'select', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
                'edad': { type: 'select', options: ['0-12 meses', '1-2 años', '3-4 años', '5-6 años', '7-8 años', '9-10 años', '11-12 años'] },
                'marca': { type: 'text', placeholder: 'Ej: Disney' },
                'color': { type: 'text', placeholder: 'Ej: Rojo' },
                'condicion': { type: 'select', options: ['Nuevo con Etiqueta', 'Nuevo sin Etiqueta', 'Poco Uso', 'Usado', 'Excelente Estado'] }
            },
            'Calzado': {
                'tipo_calzado': { type: 'select', options: ['Tenis', 'Zapatos Formales', 'Sandalias', 'Botas', 'Tacones', 'Otro'] },
                'talla_calzado': { type: 'text', placeholder: 'Ej: 42' },
                'marca': { type: 'text', placeholder: 'Ej: Nike' },
                'color': { type: 'text', placeholder: 'Ej: Blanco' },
                'condicion': { type: 'select', options: ['Nuevo con Etiqueta', 'Nuevo sin Etiqueta', 'Poco Uso', 'Usado', 'Excelente Estado'] }
            },
            'Bolsos y Carteras': {
                'tipo_bolso': { type: 'select', options: ['Bolso de Mano', 'Mochila', 'Cartera', 'Bolso de Viaje', 'Otro'] },
                'marca': { type: 'text', placeholder: 'Ej: Gucci' },
                'material': { type: 'text', placeholder: 'Ej: Cuero' },
                'color': { type: 'text', placeholder: 'Ej: Negro' },
                'condicion': { type: 'select', options: ['Nuevo con Etiqueta', 'Nuevo sin Etiqueta', 'Poco Uso', 'Usado', 'Excelente Estado'] }
            },
            'Accesorios': {
                'tipo_accesorio': { type: 'select', options: ['Reloj', 'Gafas de Sol', 'Cinturón', 'Bufanda', 'Gorra', 'Otro'] },
                'marca': { type: 'text', placeholder: 'Ej: Rolex' },
                'material': { type: 'text', placeholder: 'Ej: Oro' },
                'condicion': { type: 'select', options: ['Nuevo con Etiqueta', 'Nuevo sin Etiqueta', 'Poco Uso', 'Usado', 'Excelente Estado'] }
            },
            'Joyería y Relojes': {
                'tipo_joya': { type: 'select', options: ['Anillo', 'Collar', 'Pulsera', 'Aretes', 'Otro'] },
                'material': { type: 'text', placeholder: 'Ej: Oro' },
                'condicion': { type: 'select', options: ['Nuevo con Etiqueta', 'Nuevo sin Etiqueta', 'Poco Uso', 'Usado', 'Excelente Estado'] }
            },
            'Salud y Belleza': {
                'tipo_producto': { type: 'select', options: ['Maquillaje', 'Cuidado de la Piel', 'Perfume', 'Cuidado del Cabello', 'Productos de Baño', 'Otro'] },
                'marca': { type: 'text', placeholder: 'Ej: L\'Oréal' },
                'categoria_producto': { type: 'text', placeholder: 'Ej: Shampoo' },
                'condicion': { type: 'select', options: ['Nuevo con Etiqueta', 'Nuevo sin Etiqueta', 'Poco Uso', 'Usado', 'Excelente Estado'] }
            }
        },
        'deportes y hobbies': {
            'Bicicletas': {
                'tipo_bicicleta': { type: 'select', options: ['Mountain Bike', 'Ruta', 'BMX', 'Eléctrica', 'Híbrida', 'Infantil'] },
                'marca': { type: 'text', placeholder: 'Ej: Trek' },
                'aro': { type: 'select', options: ['12"', '16"', '20"', '24"', '26"', '27.5"', '29"'] },
                'condicion': { type: 'select', options: ['Nueva', 'Usada', 'Como Nueva'] }
            },
            'Coleccionables': {
                'tipo_articulo': { type: 'text', placeholder: 'Ej: Álbum de estampas' },
                'marca': { type: 'text', placeholder: 'Ej: Panini' },
                'condicion': { type: 'select', options: ['Nueva', 'Usada', 'Como Nueva'] }
            },
            'Deportes': {
                'tipo_articulo': { type: 'select', options: ['Ropa Deportiva', 'Calzado Deportivo', 'Balones', 'Raquetas', 'Guantes', 'Cascos', 'Pesas', 'Otros'] },
                'marca': { type: 'text', placeholder: 'Ej: Adidas' },
                'talla': { type: 'text', placeholder: 'Ej: M' },
                'condicion': { type: 'select', options: ['Nueva', 'Usada', 'Como Nueva'] }
            },
            'Instrumentos Musicales': {
                'tipo_instrumento': { type: 'select', options: ['Guitarra', 'Bajo', 'Batería', 'Piano/Teclado', 'Viento', 'Cuerdas', 'Otro'] },
                'marca': { type: 'text', placeholder: 'Ej: Yamaha' },
                'condicion': { type: 'select', options: ['Nueva', 'Usada', 'Como Nueva'] }
            },
            'Libros, Revistas y Comics': {
                'tipo_articulo': { type: 'text', placeholder: 'Ej: Libro de cocina' },
                'autor_fabricante': { type: 'text', placeholder: 'Ej: Gabriel García Márquez' },
                'condicion': { type: 'select', options: ['Nueva', 'Usada', 'Como Nueva'] }
            },
            'Otros Hobbies': {
                'tipo_articulo': { type: 'text', placeholder: 'Ej: Juego de mesa' },
                'marca': { type: 'text', placeholder: 'Ej: Hasbro' },
                'condicion': { type: 'select', options: ['Nueva', 'Usada', 'Como Nueva'] }
            }
        },
        'mascotas': {
            'Perros': {
                'tipo_anuncio': { type: 'select', options: ['Adopción', 'Venta', 'Encontrado', 'Perdido'] },
                'raza': { type: 'text', placeholder: 'Ej: Labrador' },
                'edad_mascota': { type: 'number', placeholder: 'Ej: 2' },
                'genero': { type: 'select', options: ['Macho', 'Hembra'] }
            },
            'Gatos': {
                'tipo_anuncio': { type: 'select', options: ['Adopción', 'Venta', 'Encontrado', 'Perdido'] },
                'raza': { type: 'text', placeholder: 'Ej: Siamés' },
                'edad_mascota': { type: 'number', placeholder: 'Ej: 1' },
                'genero': { type: 'select', options: ['Macho', 'Hembra'] }
            },
            'Aves': {
                'tipo_anuncio': { type: 'select', options: ['Adopción', 'Venta', 'Encontrado', 'Perdido'] },
                'raza': { type: 'text', placeholder: 'Ej: Canario' },
                'edad_mascota': { type: 'number', placeholder: 'Ej: 1' },
                'genero': { type: 'select', options: ['Macho', 'Hembra'] }
            },
            'Peces': {
                'tipo_anuncio': { type: 'select', options: ['Adopción', 'Venta', 'Encontrado', 'Perdido'] },
                'raza': { type: 'text', placeholder: 'Ej: Betta' }
            },
            'Otros Animales': {
                'tipo_anuncio': { type: 'select', options: ['Adopción', 'Venta', 'Encontrado', 'Perdido'] },
                'raza': { type: 'text', placeholder: 'Ej: Conejo' },
                'edad_mascota': { type: 'number', placeholder: 'Ej: 3' },
                'genero': { type: 'select', options: ['Macho', 'Hembra'] }
            },
            'Accesorios para Mascotas': {
                'tipo_accesorio': { type: 'select', options: ['Collar', 'Correa', 'Jaula', 'Comida', 'Otro'] },
                'marca': { type: 'text', placeholder: 'Ej: Pedigree' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Bueno', 'Usado - Regular'] }
            }
        },
        'servicios': {
            'Servicios de Construcción': {
                'tipo_servicio': { type: 'select', options: ['Construcción General', 'Remodelación', 'Albañilería', 'Pintura', 'Electricidad', 'Plomería', 'Carpintería', 'Techado', 'Otros'] },
                'modalidad': { type: 'select', options: ['Presencial', 'A domicilio', 'Virtual/Online', 'Híbrido'] },
                'experiencia': { type: 'select', options: ['Menos de 1 año', '1-3 años', '3-5 años', 'Más de 5 años'] }
            },
            'Servicios de Educación': {
                'tipo_servicio': { type: 'select', options: ['Clases Particulares', 'Tutoría Académica', 'Preparación de Exámenes', 'Idiomas', 'Música', 'Arte', 'Deportes', 'Informática', 'Otros'] },
                'modalidad': { type: 'select', options: ['Presencial', 'A domicilio', 'Virtual/Online', 'Híbrido'] },
                'experiencia': { type: 'select', options: ['Menos de 1 año', '1-3 años', '3-5 años', 'Más de 5 años'] }
            },
            'Servicios de Eventos': {
                'tipo_servicio': { type: 'select', options: ['Organización de Eventos', 'Catering', 'Decoración', 'Fotografía', 'Video', 'Música/DJ', 'Animación', 'Alquiler de Equipos', 'Otros'] },
                'modalidad': { type: 'select', options: ['Presencial', 'A domicilio', 'Virtual/Online', 'Híbrido'] },
                'experiencia': { type: 'select', options: ['Menos de 1 año', '1-3 años', '3-5 años', 'Más de 5 años'] }
            },
            'Servicios de Salud': {
                'tipo_servicio': { type: 'select', options: ['Consultas Médicas', 'Terapia Física', 'Psicología', 'Nutrición', 'Enfermería', 'Cuidado de Adultos Mayores', 'Masajes Terapéuticos', 'Otros'] },
                'modalidad': { type: 'select', options: ['Presencial', 'A domicilio', 'Virtual/Online', 'Híbrido'] },
                'experiencia': { type: 'select', options: ['Menos de 1 año', '1-3 años', '3-5 años', 'Más de 5 años'] }
            },
            'Servicios de Tecnología': {
                'tipo_servicio': { type: 'select', options: ['Reparación de Computadoras', 'Reparación de Celulares', 'Desarrollo Web', 'Diseño Gráfico', 'Soporte Técnico', 'Instalación de Redes', 'Consultoría IT', 'Otros'] },
                'modalidad': { type: 'select', options: ['Presencial', 'A domicilio', 'Virtual/Online', 'Híbrido'] },
                'experiencia': { type: 'select', options: ['Menos de 1 año', '1-3 años', '3-5 años', 'Más de 5 años'] }
            },
            'Servicios para el Hogar': {
                'tipo_servicio': { type: 'select', options: ['Limpieza', 'Jardinería', 'Reparaciones Generales', 'Cerrajería', 'Fumigación', 'Mudanzas', 'Lavandería', 'Cuidado de Niños', 'Otros'] },
                'modalidad': { type: 'select', options: ['Presencial', 'A domicilio', 'Virtual/Online', 'Híbrido'] },
                'experiencia': { type: 'select', options: ['Menos de 1 año', '1-3 años', '3-5 años', 'Más de 5 años'] }
            },
            'Otros Servicios': {
                'tipo_servicio': { type: 'text', placeholder: 'Describe el tipo de servicio' },
                'modalidad': { type: 'select', options: ['Presencial', 'A domicilio', 'Virtual/Online', 'Híbrido'] },
                'experiencia': { type: 'select', options: ['Menos de 1 año', '1-3 años', '3-5 años', 'Más de 5 años'] }
            }
        },
        'negocios': {
            'Equipos para Negocios': {
                'tipo_equipo': { type: 'select', options: ['Computadoras', 'Impresoras', 'Fotocopiadoras', 'Teléfonos/Centrales', 'Muebles de Oficina', 'Cajas Registradoras/POS', 'Equipos de Seguridad', 'Aire Acondicionado', 'Máquina de Café', 'Otros'] },
                'marca': { type: 'text', placeholder: 'Ej: HP' },
                'modelo': { type: 'text', placeholder: 'Ej: LaserJet' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Excelente', 'Usado - Bueno', 'Usado - Regular', 'Reacondicionado', 'Para Repuestos'] }
            },
            'Maquinaria para Negocios': {
                'tipo_equipo': { type: 'select', options: ['Maquinaria Industrial', 'Equipos de Construcción', 'Equipos de Restaurante', 'Equipos de Panadería', 'Equipos de Lavandería', 'Equipos Agrícolas', 'Equipos de Limpieza Industrial', 'Generadores', 'Compresores', 'Otros'] },
                'marca': { type: 'text', placeholder: 'Ej: Caterpillar' },
                'modelo': { type: 'text', placeholder: 'Ej: Excavadora' },
                'anio': { type: 'number', placeholder: 'Ej: 2020' },
                'condicion': { type: 'select', options: ['Nuevo', 'Usado - Excelente', 'Usado - Bueno', 'Usado - Regular', 'Reacondicionado', 'Para Repuestos'] }
            },
            'Negocios en Venta': {
                'tipo_negocio': { type: 'select', options: ['Restaurante', 'Cafetería', 'Tienda de Ropa', 'Supermercado/Minisuper', 'Farmacia', 'Ferretería', 'Oficina/Consultorio', 'Taller/Mecánica', 'Salón de Belleza', 'Gimnasio', 'Industrial', 'Otros'] },
                'años_operacion': { type: 'select', options: ['Menos de 1 año', '1-3 años', '3-5 años', 'Más de 5 años', 'Más de 10 años'] },
                'incluye': { type: 'text', placeholder: 'Ej: Local propio, inventario, equipos, clientela' },
                'razon_venta': { type: 'select', options: ['Cambio de rubro', 'Viaje al extranjero', 'Jubilación', 'Falta de tiempo', 'Problemas de salud', 'Otros'] }
            }
        },
        'comunidad': {
            'Clases y Cursos': {
                'tipo_clase': { type: 'select', options: ['Idioma', 'Música', 'Deporte', 'Arte', 'Otro'] },
                'modalidad': { type: 'select', options: ['Presencial', 'Virtual', 'Híbrido'] },
                'nivel': { type: 'select', options: ['Principiante', 'Intermedio', 'Avanzado'] }
            },
            'Eventos': {
                'tipo_evento': { type: 'select', options: ['Concierto', 'Fiesta', 'Conferencia', 'Otro'] },
                'fecha_evento': { type: 'date' },
                'ubicacion_evento': { type: 'text', placeholder: 'Ej: Teatro Nacional' }
            },
            'Otros': {
                'tipo_anuncio': { type: 'select', options: ['Oferta', 'Búsqueda', 'Anuncio General'] }
            }
        }
    };

    // --- DATOS DE SUBCATEGORÍAS DE ELECTRÓNICA ---
    const electronicsSubcategories = {
        "Celulares y Teléfonos": ["marca", "modelo", "almacenamiento", "memoria_ram", "condicion"],
        "Computadoras": ["tipo_computadora", "marca", "procesador", "memoria_ram", "almacenamiento", "tamano_pantalla", "condicion"],
        "Consolas y Videojuegos": ["plataforma", "modelo", "almacenamiento", "condicion"],
        "Audio y Video": ["tipo_articulo", "marca", "modelo", "condicion"],
        "Fotografía": ["tipo_equipo", "marca", "modelo", "condicion"]
    };

    // --- DATOS DE SUBCATEGORÍAS DE HOGAR Y MUEBLES ---
    const homeFurnitureSubcategories = {
        "Artículos de Cocina": ["tipo_articulo", "material", "marca", "condicion"],
        "Decoración": ["tipo_decoracion", "material", "color", "dimensiones", "condicion"],
        "Electrodomésticos": ["tipo_electrodomestico", "marca", "modelo", "condicion"],
        "Jardín y Exterior": ["tipo_articulo", "material", "condicion"],
        "Muebles": ["tipo_mueble", "material", "color", "dimensiones", "condicion"]
    };

    // --- DATOS DE SUBCATEGORÍAS DE MODA Y BELLEZA ---
    const fashionSubcategories = {
        "Ropa de Mujer": ["tipo_prenda", "talla", "marca", "color", "condicion"],
        "Ropa de Hombre": ["tipo_prenda", "talla", "marca", "color", "condicion"],
        "Ropa de Niños": ["tipo_prenda", "talla", "edad", "marca", "color", "condicion"],
        "Calzado": ["tipo_calzado", "talla_calzado", "marca", "color", "condicion"],
        "Bolsos y Carteras": ["tipo_bolso", "marca", "material", "color", "condicion"],
        "Accesorios": ["tipo_accesorio", "marca", "material", "condicion"],
        "Joyería y Relojes": ["tipo_joya", "material", "condicion"],
        "Salud y Belleza": ["tipo_producto", "marca", "categoria_producto", "condicion"]
    };

    // ========================================
    // CONFIGURACIÓN DE SUBCATEGORÍAS - DEPORTES Y HOBBIES
    // ========================================
    const sportsSubcategories = {
        "Bicicletas": ["tipo_bicicleta", "marca", "aro", "condicion"],
        "Coleccionables": ["tipo_articulo", "marca", "condicion"],
        "Deportes": ["tipo_articulo", "marca", "talla", "condicion"],
        "Instrumentos Musicales": ["tipo_instrumento", "marca", "condicion"],
        "Libros, Revistas y Comics": ["tipo_articulo", "autor_fabricante", "condicion"],
        "Otros Hobbies": ["tipo_articulo", "marca", "condicion"]
    };

    // ========================================
    // CONFIGURACIÓN DE SUBCATEGORÍAS - MASCOTAS
    // ========================================
    const petsSubcategories = {
        "Perros": ["tipo_anuncio", "raza", "edad_mascota", "genero"],
        "Gatos": ["tipo_anuncio", "raza", "edad_mascota", "genero"],
        "Aves": ["tipo_anuncio", "raza", "edad_mascota", "genero"],
        "Peces": ["tipo_anuncio", "raza", "edad_mascota"],
        "Otros Animales": ["tipo_anuncio", "raza", "edad_mascota", "genero"],
        "Accesorios para Mascotas": ["tipo_accesorio", "marca", "condicion"]
    };

    // ========================================
    // CONFIGURACIÓN DE SUBCATEGORÍAS - SERVICIOS
    // ========================================
    const servicesSubcategories = {
        "Servicios de Construcción": ["tipo_servicio", "modalidad", "experiencia"],
        "Servicios de Educación": ["tipo_servicio", "modalidad", "experiencia"],
        "Servicios de Eventos": ["tipo_servicio", "modalidad", "experiencia"],
        "Servicios de Salud": ["tipo_servicio", "modalidad", "experiencia"],
        "Servicios de Tecnología": ["tipo_servicio", "modalidad", "experiencia"],
        "Servicios para el Hogar": ["tipo_servicio", "modalidad", "experiencia"],
        "Otros Servicios": ["tipo_servicio", "modalidad", "experiencia"]
    };

    // ========================================
    // CONFIGURACIÓN DE SUBCATEGORÍAS - NEGOCIOS
    // ========================================
    const businessSubcategories = {
        "Equipos para Negocios": ["tipo_equipo", "marca", "modelo", "condicion"],
        "Maquinaria para Negocios": ["tipo_equipo", "marca", "modelo", "condicion", "anio"],
        "Negocios en Venta": ["tipo_negocio", "años_operacion", "incluye", "razon_venta"]
    };

    // ========================================
    // CONFIGURACIÓN DE SUBCATEGORÍAS - COMUNIDAD
    // ========================================
    const communitySubcategories = {
        "Clases y Cursos": ["tipo_clase", "modalidad", "nivel"],
        "Eventos": ["tipo_evento", "fecha_evento", "ubicacion_evento"],
        "Otros": ["tipo_anuncio"]
    };

    // --- DATOS DE SUBCATEGORÍAS DE VEHÍCULOS ---
    const vehicleSubcategories = {
        "Autos": ["marca", "modelo", "anio", "kilometraje", "transmision", "combustible", "color", "condicion"],
        "Motos": ["marca", "modelo", "anio", "kilometraje", "cilindraje", "tipo_moto", "color", "condicion"],
        "Camiones": ["marca", "modelo", "anio", "kilometraje", "transmision", "combustible", "capacidad_carga", "condicion"],
        "Otros Vehículos": ["marca", "modelo", "anio", "tipo_vehiculo", "condicion"]
    };

    // --- DATOS DE SUBCATEGORÍAS DE INMUEBLES ---
    const realEstateSubcategories = {
        "Casas": ["tipo_operacion", "m2", "habitaciones", "baños", "estacionamientos", "condicion"],
        "Apartamentos": ["tipo_operacion", "m2", "habitaciones", "baños", "estacionamientos", "piso", "condicion"],
        "Terrenos": ["tipo_operacion", "m2", "uso_suelo", "servicios"],
        "Locales Comerciales": ["tipo_operacion", "m2", "baños", "ubicacion_comercial", "condicion"],
        "Oficinas": ["tipo_operacion", "m2", "baños", "estacionamientos", "piso", "condicion"]
    };

    // --- FUNCIONES AUXILIARES PARA EL PASO 3 ---
function showDynamicFields() {
    // Limpia todas las secciones dinámicas antes de mostrar la nueva
    document.querySelectorAll('.attribute-section').forEach(section => {
        section.style.display = 'none';
        const inputs = section.querySelectorAll('input, select, textarea');
        inputs.forEach(el => el.value = '');
    });

    // Deshabilitar todos los inputs de secciones ocultas
    vehicleDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    realestateDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    electronicsDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    homeFurnitureDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    fashionDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    sportsDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    petsDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    servicesDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    businessDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);
    communityDetails.querySelectorAll('input, select').forEach(el => el.disabled = true);

    if (selectedMainCategory.toLowerCase().includes('vehículo') || selectedMainCategory.toLowerCase().includes('auto') || selectedMainCategory.toLowerCase().includes('carro')) {
        vehicleDetails.style.display = 'block';
        vehicleDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
    } else if (selectedMainCategory.toLowerCase().includes('inmueble') || selectedMainCategory.toLowerCase().includes('casa') || selectedMainCategory.toLowerCase().includes('apartamento')) {
        realestateDetails.style.display = 'block';
        realestateDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
    } else if (selectedMainCategory.toLowerCase().includes('electrónica')) {
        electronicsDetails.style.display = 'block';
        electronicsDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
        if (selectedSubcategory) {
            showElectronicsFields();
        }
    } else if (selectedMainCategory.toLowerCase().includes('hogar') || selectedMainCategory.toLowerCase().includes('mueble')) {
        homeFurnitureDetails.style.display = 'block';
        homeFurnitureDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
        if (selectedSubcategory) {
            showHomeFurnitureFields();
        }
    } else if (selectedMainCategory.toLowerCase().includes('moda') || selectedMainCategory.toLowerCase().includes('belleza') || selectedMainCategory.toLowerCase().includes('ropa')) {
        fashionDetails.style.display = 'block';
        fashionDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
        if (selectedSubcategory) {
            showFashionFields();
        }
    } else if (selectedMainCategory.toLowerCase().includes('deportes') || selectedMainCategory.toLowerCase().includes('hobbies')) {
        sportsDetails.style.display = 'block';
        sportsDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
        if (selectedSubcategory) {
            showSportsFields();
        }
    } else if (selectedMainCategory.toLowerCase().includes('mascota')) {
        petsDetails.style.display = 'block';
        petsDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
        if (selectedSubcategory) {
            showPetsFields();
        }
    } else if (selectedMainCategory.toLowerCase().includes('servicio')) {
        servicesDetails.style.display = 'block';
        servicesDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
        if (selectedSubcategory) {
            showServicesFields();
        }
    } else if (selectedMainCategory.toLowerCase().includes('negocio')) {
        businessDetails.style.display = 'block';
        businessDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
        if (selectedSubcategory) {
            showBusinessFields();
        }
    } else if (selectedMainCategory.toLowerCase().includes('comunidad')) {
        communityDetails.style.display = 'block';
        communityDetails.querySelectorAll('input, select').forEach(el => el.disabled = false);
        if (selectedSubcategory) {
            showCommunityFields();
        }
    }
    
    // Actualizar nombres dinámicos de categoría
    updateDynamicCategoryNames();
}

// Función genérica para mostrar campos de cualquier categoría
function showCategoryFields(categoryKey, containerId, sectionId) {
    const container = document.getElementById(containerId);
    const mainSection = document.getElementById(sectionId);

    if (!container || !mainSection) {
        console.error('Contenedores HTML no encontrados');
        return;
    }

    // Forzar visibilidad
    mainSection.style.display = 'block';
    container.innerHTML = '';

    // Obtener configuración de campos para la subcategoría seleccionada
    const subcategoryConfig = categoryFieldConfigs[categoryKey]?.[selectedSubcategory];
    if (!subcategoryConfig) {
        console.log('No fields config found for subcategory:', selectedSubcategory, 'in category:', categoryKey);
        return;
    }

    // Añadir título
    const titleDiv = document.createElement('div');
    titleDiv.innerHTML = `<h4 style="color: #0a2342; margin-bottom: 20px; text-align: left;">Especificaciones para ${selectedSubcategory}</h4>`;
    container.appendChild(titleDiv);

    // Crear campos dinámicos
    Object.entries(subcategoryConfig).forEach(([fieldName, fieldConfig]) => {
        const fieldDiv = document.createElement('div');
        fieldDiv.className = 'form-group';
        fieldDiv.style.marginBottom = '15px';

        // Crear label
        const label = document.createElement('label');
        label.textContent = fieldName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        label.setAttribute('for', `attr-${fieldName}`);
        fieldDiv.appendChild(label);

        // Crear input/select según el tipo
        let input;
        if (fieldConfig.type === 'select') {
            input = document.createElement('select');
            input.innerHTML = `<option value="">Selecciona</option>` +
                fieldConfig.options.map(option => `<option value="${option}">${option}</option>`).join('');
        } else {
            input = document.createElement('input');
            input.type = fieldConfig.type;
            input.placeholder = fieldConfig.placeholder || '';
        }

        input.id = `attr-${fieldName}`;
        input.name = fieldName;
        fieldDiv.appendChild(input);
        container.appendChild(fieldDiv);
    });
}

function showElectronicsFields() {
    showCategoryFields('electrónica', 'electronics-fields', 'electronics-details');
}

function showHomeFurnitureFields() {
    showCategoryFields('hogar y muebles', 'home-furniture-fields', 'home-furniture-details');
}

function showFashionFields() {
    showCategoryFields('moda y belleza', 'fashion-fields', 'fashion-details');
}

function showSportsFields() {
    showCategoryFields('deportes y hobbies', 'sports-fields', 'sports-details');
}

function showPetsFields() {
    showCategoryFields('mascotas', 'pets-fields', 'pets-details');
}

function showServicesFields() {
    showCategoryFields('servicios', 'services-fields', 'services-details');
}

function showBusinessFields() {
    showCategoryFields('negocios', 'business-fields', 'business-details');
}

function showCommunityFields() {
    showCategoryFields('comunidad', 'community-fields', 'community-details');
}

function showPetsFields() {
    showCategoryFields('mascotas', 'pets-fields', 'pets-details');
}

function showServicesFields() {
    showCategoryFields('servicios', 'services-fields', 'services-details');
}

function showBusinessFields() {
    showCategoryFields('negocios', 'business-fields', 'business-details');
}

function showCommunityFields() {
    showCategoryFields('comunidad', 'community-fields', 'community-details');
}

    function loadContactInfo() {
        if (userInfo) {
            contactName.value = userInfo.user_metadata?.full_name || userInfo.email.split('@')[0];
            contactEmail.removeAttribute('readonly');
            contactEmail.disabled = false;
            contactEmail.value = userInfo.email;
        }
    }

    // --- FUNCIÓN PARA OBTENER INFO DE USUARIO ---
    async function getUserInfo() {
        const { data: { user }, error } = await supabase.auth.getUser();
        if (user && !error) {
            userInfo = user;
        } else {
            console.error('Error obteniendo usuario:', error);
        }
    }

    // --- FUNCIÓN PARA MOSTRAR MODAL DE PLANES ---
    const showPlanSelectionModal = () => {
        console.log("🎯 Iniciando showPlanSelectionModal...");
        const modalHTML = `
            <div class="modal-overlay" id="planSelectionModal">
                <div class="modal-content plan-modal">
                    <div class="modal-header">
                        <h2>Selecciona tu Plan</h2>
                        <p class="modal-subtitle">Elige el plan que mejor se adapte a tus necesidades</p>
                    </div>
                    <div class="plans-container">
                        <div class="plan-option plan-free" data-plan="gratis">
                            <div class="plan-badge">Recomendado</div>
                            <h3>GRATIS</h3>
                            <p class="plan-price">$0.00</p>
                            <ul class="plan-features">
                                <li>✓ Hasta 3 fotos</li>
                                <li>✓ Publicación inmediata</li>
                                <li>✓ Acceso a 500+ compradores</li>
                                <li>✓ 30 días de vigencia</li>
                            </ul>
                            <button class="btn-plan btn-plan-free" data-plan="gratis">
                                Seleccionar
                            </button>
                        </div>

                        <div class="plan-option plan-basico" data-plan="basico">
                            <div class="plan-badge">Popular</div>
                            <h3>BÁSICO</h3>
                            <p class="plan-price">$5.00</p>
                            <ul class="plan-features">
                                <li>✓ Hasta 5 fotos</li>
                                <li>✓ Destaca sobre anuncios gratis</li>
                                <li>✓ Acceso a 2000+ compradores</li>
                                <li>✓ Reposicionamiento diario</li>
                                <li>✓ 1 Optimización de descripción con IA</li>
                                <li>✓ 30 días de vigencia</li>
                            </ul>
                            <button class="btn-plan btn-plan-paid" data-plan="basico">
                                Seleccionar
                            </button>
                        </div>

                        <div class="plan-option plan-premium" data-plan="premium">
                            <div class="plan-badge">Best Seller</div>
                            <h3>PREMIUM</h3>
                            <p class="plan-price">$10.00</p>
                            <ul class="plan-features">
                                <li>✓ Hasta 10 fotos + carrusel</li>
                                <li>✓ Destacado en resultados</li>
                                <li>✓ Acceso a 5000+ compradores</li>
                                <li>✓ Estadísticas básicas</li>
                                <li>✓ 3 Optimizaciones de descripción con IA</li>
                                <li>✓ Reposicionamiento cada 6 horas</li>
                                <li>✓ 30 días de vigencia</li>
                            </ul>
                            <button class="btn-plan btn-plan-paid" data-plan="premium">
                                Seleccionar
                            </button>
                        </div>

                        <div class="plan-option plan-destacado" data-plan="destacado">
                            <h3>DESTACADO</h3>
                            <p class="plan-price">$20.00</p>
                            <ul class="plan-features">
                                <li>✓ Hasta 15 fotos + carrusel</li>
                                <li>✓ Posición premium en búsquedas</li>
                                <li>✓ Acceso a 10000+ compradores</li>
                                <li>✓ Estadísticas detalladas</li>
                                <li>✓ 5 Optimizaciones de descripción con IA</li>
                                <li>✓ Reposicionamiento cada 3 horas</li>
                                <li>✓ 1 video HD</li>
                                <li>✓ 30 días de vigencia</li>
                            </ul>
                            <button class="btn-plan btn-plan-paid" data-plan="destacado">
                                Seleccionar
                            </button>
                        </div>
                    </div>
                    <button class="btn-close-modal" id="closePlanModal">✕</button>
                </div>
            </div>
        `;

        // Agregar modal al DOM
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        const modal = document.getElementById('planSelectionModal');
        console.log("✅ Modal agregado al DOM:", !!modal);
        
        // Cerrar modal
        document.getElementById('closePlanModal').addEventListener('click', () => {
            modal.remove();
        });

        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });

        // Manejar selección de plan
        document.querySelectorAll('.btn-plan').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const selectedPlan = e.target.dataset.plan;
                const isPaidPlan = e.target.classList.contains('btn-plan-paid');

                // Guardar plan seleccionado en sessionStorage
                sessionStorage.setItem('selectedPlan', selectedPlan);

                if (isPaidPlan) {
                    // Redirigir a página de pago
                    window.location.href = `payment.html?plan=${selectedPlan}`;
                } else {
                    // Plan gratis: redirigir a registro
                    window.location.href = `registro.html?plan=gratis`;
                }
            });
        });

        // Mostrar modal con animación
        setTimeout(() => {
            modal.classList.add('show');
        }, 10);
    };

    // --- FUNCIÓN PARA MOSTRAR MODAL DE LOGIN PARA PUBLICAR ---
    const showLoginModalForPublishing = () => {
        console.log("🔐 Mostrando modal de login para publicar...");
        const modalHTML = `
            <div class="modal-overlay" id="loginForPublishingModal">
                <div class="modal-content login-modal" style="max-width: 500px; padding: 40px;">
                    <button class="btn-close-modal" id="closeLoginModal" style="position: absolute; top: 15px; right: 15px; background: none; border: none; font-size: 24px; cursor: pointer; color: #666;">✕</button>
                    
                    <div class="modal-header" style="text-align: center; margin-bottom: 30px;">
                        <h2 style="font-size: 24px; margin: 0 0 10px 0; color: #333;">Inicia sesión para publicar</h2>
                        <p style="color: #999; margin: 0; font-size: 14px;">Elige tu método de inicio de sesión preferido</p>
                    </div>

                    <div class="login-options" style="display: flex; flex-direction: column; gap: 12px;">
                        <!-- Google Login -->
                        <button class="btn-login-social google-login" style="display: flex; align-items: center; justify-content: center; gap: 12px; padding: 14px 20px; border: 1px solid #dadce0; border-radius: 8px; background: white; font-size: 16px; font-weight: 500; cursor: pointer; transition: all 0.3s; color: #333;">
                            <svg width="20" height="20" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                            </svg>
                            Continuar con Google
                        </button>

                        <!-- Facebook Login -->
                        <button class="btn-login-social facebook-login" style="display: flex; align-items: center; justify-content: center; gap: 12px; padding: 14px 20px; border: none; border-radius: 8px; background: #1877F2; color: white; font-size: 16px; font-weight: 500; cursor: pointer; transition: all 0.3s;">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                            </svg>
                            Continuar con Facebook
                        </button>

                        <!-- Email Login -->
                        <button class="btn-login-email" style="display: flex; align-items: center; justify-content: center; gap: 12px; padding: 14px 20px; border: 1px solid #dadce0; border-radius: 8px; background: white; color: #333; font-size: 16px; font-weight: 500; cursor: pointer; transition: all 0.3s; margin-top: 8px;">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                                <polyline points="22,6 12,13 2,6"></polyline>
                            </svg>
                            Continuar con email
                        </button>
                    </div>

                    <div style="text-align: center; font-size: 12px; color: #999; margin-top: 20px; line-height: 1.6;">
                        Al continuar, aceptas nuestros <a href="#" style="color: #007bff; text-decoration: none;">Términos de servicio</a> y <a href="#" style="color: #007bff; text-decoration: none;">Política de privacidad</a>
                    </div>
                </div>
            </div>
        `;

        // Agregar modal al DOM
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        const modal = document.getElementById('loginForPublishingModal');
        console.log("✅ Modal de login agregado al DOM:", !!modal);
        
        // Cerrar modal
        document.getElementById('closeLoginModal').addEventListener('click', () => {
            modal.remove();
        });

        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });

        // Manejar clics en opciones de login
        const googleBtn = modal.querySelector('.google-login');
        const facebookBtn = modal.querySelector('.facebook-login');
        const emailBtn = modal.querySelector('.btn-login-email');

        googleBtn.addEventListener('click', async () => {
            console.log("🔐 Login con Google iniciado...");
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: window.location.origin + '/publicar.html'
                }
            });
            if (error) console.error("Error Google:", error);
        });

        facebookBtn.addEventListener('click', async () => {
            console.log("🔐 Login con Facebook iniciado...");
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'facebook',
                options: {
                    redirectTo: window.location.origin + '/publicar.html'
                }
            });
            if (error) console.error("Error Facebook:", error);
        });

        emailBtn.addEventListener('click', () => {
            console.log("📧 Redirigiendo a login por email...");
            window.location.href = 'login.html';
        });

        // Mostrar modal con animación
        setTimeout(() => {
            modal.classList.add('show');
        }, 10);
    };

    // --- FUNCIÓN DE RESTRICCIONES DE PLAN (VERSión LIMPIA) ---
    const updatePlanRestrictions = (planId) => {
        // 1. Limpieza total del nombre del plan
        const plan = planId ? planId.toLowerCase().trim() : 'free';
        console.log('--- VALIDANDO ACCESO PARA PLAN:', plan, '---');
        
        // 2. Definir límites (Solo 3 planes oficiales)
        let maxImages = 5;
        if (plan === 'basico') maxImages = 10;
        if (plan === 'premium') maxImages = 15;
        if (plan === 'destacado') maxImages = 20;

        // 3. Seleccionar el contenedor padre y los campos premium (Video y Redes)
        const videoBlock = document.querySelector('.video-block');
        const videoContainer = document.querySelector('.plan-video-feature');
        const redesContainer = document.querySelector('.plan-top-feature');

        const vipContainers = [videoContainer, redesContainer].filter(el => el !== null);

        // 4. LA REGLA: Solo Destacado muestra estos campos
        const esDestacado = (plan === 'destacado'); 

        if (esDestacado) {
            console.log("🔓 MOSTRANDO CAMPOS PARA DESTACADO...");
            // Mostrar el contenedor padre
            if (videoBlock) videoBlock.style.display = 'block';
            // Mostrar cada campo
            vipContainers.forEach(el => {
                el.style.display = 'block';
                el.style.opacity = '1';
                el.style.filter = 'none';
                el.style.pointerEvents = 'auto';
                
                const inputs = el.querySelectorAll('input, select, textarea');
                inputs.forEach(i => {
                    i.disabled = false;
                    i.removeAttribute('disabled');
                });
            });
        } else {
            console.log("🔒 OCULTANDO CAMPOS PREMIUM (Solo Destacado)");
            // Ocultar cada campo
            vipContainers.forEach(el => {
                el.style.display = 'none';
            });
            // Ocultar el contenedor padre
            if (videoBlock) videoBlock.style.display = 'none';
        }

        // 5. Actualizar interfaz de imágenes
        window.maxAllowedImages = maxImages;
        const maxImagesText = document.getElementById('max-images-text');
        if (maxImagesText) {
            maxImagesText.innerHTML = `Puedes subir hasta <strong>${maxImages}</strong> imágenes con tu plan <strong>${plan.toUpperCase()}</strong>.`;
        }
    };

    // --- FUNCIÓN DE NAVEGACIÓN (ROBUSTA) ---
    const navigateToStep = (stepNumber) => {
        // Ocultar todos los pasos
        document.querySelectorAll('.form-section').forEach(section => {
            section.style.display = 'none';
        });
        
        // Mostrar el paso específico
        document.getElementById(`step-${stepNumber}`).style.display = 'block';
        
        // SI es paso 2 (Detalles), actualizar restricciones del plan
        if (stepNumber === 2) {
            // Primero intentar obtener del sessionStorage, luego del radio button
            let selectedPlan = sessionStorage.getItem('selectedPlan');
            if (!selectedPlan) {
                selectedPlan = document.querySelector('input[name="plan"]:checked')?.value;
            }
            console.log('Plan seleccionado para restricciones:', selectedPlan);
            if (selectedPlan) {
                if (typeof updatePlanRestrictions === 'function') {
                    updatePlanRestrictions(selectedPlan);
                }
            }

            const titleInput = document.getElementById('title');
            const mainCategoryText = (window.mcI18n ? window.mcI18n.optText(categorySelectStep4?.options[categorySelectStep4.selectedIndex]) : categorySelectStep4?.options[categorySelectStep4.selectedIndex]?.text) || ''; // Usamos la categoría del paso 2
            const subcategoryValue = subcategorySelectStep4?.value || '';
            
            let placeholder = "Ej: Descripción breve y atractiva de tu artículo"; // Nuevo placeholder por defecto

            // Mapeo de categorías principales a placeholders
            const placeholderMap = {
                'Vehículos': `Ej: Vendo ${subcategoryValue || 'Vehículo'}, Como Nuevo`,
                'Inmuebles': `Ej: Se Vende ${subcategoryValue || 'Propiedad'} en [Ubicación]`,
                'Empleos y Servicios': `Ej: Ofrezco Servicios de ${subcategoryValue || 'Profesional'}`,
                'Servicios': `Ej: ${subcategoryValue || 'Servicio'} a Domicilio`,
                'Comunidad': `Ej: ${subcategoryValue || 'Anuncio de Comunidad'}`,
                'Mascotas': `Ej: Adopción Responsable de ${subcategoryValue || 'Mascota'}`,
                'Electrónica': `Ej: ${subcategoryValue || 'Artículo Electrónico'} en Buen Estado`,
                'Hogar y Muebles': `Ej: Vendo ${subcategoryValue || 'Mueble'} para Sala`,
                'Moda y Belleza': `Ej: Vendo ${subcategoryValue || 'Artículo de Moda'}, Talla M`,
                'Deportes y Hobbies': `Ej: Vendo ${subcategoryValue || 'Artículo Deportivo'}, Poco Uso`,
                'Negocios': `Ej: Oportunidad de Inversión en ${subcategoryValue || 'Negocio'}`
            };

            // Asignar el placeholder correspondiente a la categoría principal
            if (placeholderMap[mainCategoryText]) {
                placeholder = placeholderMap[mainCategoryText];
            }
            
            titleInput.placeholder = placeholder;
            
            // Mantener la lógica de mostrar/ocultar los campos de atributos
            showDynamicFields();
            loadContactInfo();
        }
        // --- FIN DEL BLOQUE DE NAVEGACIÓN ---

        progressSteps.forEach((step, index) => {
            step.classList.remove('active', 'completed');
            const currentStepNumber = parseInt(step.dataset.step, 10);
            if (currentStepNumber < stepNumber) {
                step.classList.add('completed');
            } else if (currentStepNumber === stepNumber) {
                step.classList.add('active');
            }
        });
    };
    
    // --- LÓGICA DE CATEGORÍAS ---
    async function loadAllCategories() {
        console.log('Loading categories...');
        console.log('categorySelect:', categorySelect);

        if (!categorySelect && !categorySelectStep4) {
            console.error('❌ No category select elements found!');
            return;
        }

        // Cargar desde la base de datos como en editar
        const { data, error } = await supabase.from('categorias').select('id, nombre, parent_id');
        if (error) {
            console.error("Error al cargar categorías:", error);
            // Fallback a DEFAULT_CATEGORIES
            allCategories = DEFAULT_CATEGORIES;
        } else {
            allCategories = data;
        }

        const mainCategories = allCategories.filter(c => c.parent_id === null);
        console.log('Main categories loaded:', mainCategories.map(c => c.nombre));

        // Cargar en el selector del Paso 1
        if (categorySelect) {
            categorySelect.innerHTML = '<option value="" disabled selected>Selecciona una categoría principal</option>';
            mainCategories.forEach(group => {
                const option = document.createElement('option');
                option.value = group.id;
                option.textContent = group.nombre;
                categorySelect.appendChild(option);
            });
        }

        // Cargar en el selector del Paso 4 (unificado)
        if (categorySelectStep4) {
            categorySelectStep4.innerHTML = '<option value="" disabled selected>Selecciona una categoría principal</option>';
            mainCategories.forEach(group => {
                const option = document.createElement('option');
                option.value = group.id;
                option.textContent = group.nombre;
                categorySelectStep4.appendChild(option);
            });
        }

        console.log('✅ Categories loaded successfully');
    }

    // Función para manejar cambio de categoría (compartida)
    function handleCategoryChange(selectElement, subcategoryGroupEl, subcategorySelectEl) {
        const selectedParentId = parseInt(selectElement.value, 10);
        selectedMainCategory = allCategories.find(c => c.id === selectedParentId)?.nombre || '';
        console.log('Category changed. Selected Main Category:', selectedMainCategory, 'ID:', selectedParentId);
        const subcategories = allCategories.filter(c => c.parent_id === selectedParentId);

        if (selectedMainCategory.toLowerCase().includes('electrónica')) {
            console.log('Fetching subcategories for Electronics...');
            console.log('Subcategories data:', subcategories);
        }

        if (subcategories.length > 0) {
            subcategorySelectEl.innerHTML = '<option value="" disabled selected>Selecciona una subcategoría</option>';
            subcategories.forEach(sub => {
                const option = document.createElement('option');
                option.value = sub.nombre;
                option.textContent = sub.nombre;
                subcategorySelectEl.appendChild(option);
            });
            subcategoryGroupEl.style.display = 'block';
            console.log('Subcategories loaded:', subcategories.map(s => s.nombre));
        } else {
            // Si una categoría principal no tiene hijos, la tratamos como la selección final
            subcategoryGroupEl.style.display = 'none';
            subcategorySelectEl.innerHTML = '';
            console.log('No subcategories for this main category.');
        }

        // Mostrar campos dinámicos inmediatamente al cambiar categoría
        console.log('Calling showDynamicFields from category change.');
        showDynamicFields();
    }

    // Event listener para categoría del Paso 1
    if (categorySelect) {
        categorySelect.addEventListener('change', function() {
            handleCategoryChange(this, subcategoryGroup, subcategorySelect);
        });
    }

    // Event listener para categoría del Paso 4 (unificado)
    if (categorySelectStep4) {
        categorySelectStep4.addEventListener('change', function() {
            handleCategoryChange(this, subcategoryGroupStep4, subcategorySelectStep4);
        });
    }

    // Función para actualizar los nombres dinámicos de categoría en los títulos
    function updateDynamicCategoryNames() {
        const vehicleDetails = document.getElementById('vehicle-details');
        const realestateDetails = document.getElementById('realestate-details');
        
        // Actualizar título de vehículos
        if (vehicleDetails) {
            const vehicleCategoryName = vehicleDetails.querySelector('.dynamic-category-name');
            if (vehicleCategoryName) {
                if (selectedSubcategory && selectedSubcategory.trim() !== '') {
                    vehicleCategoryName.textContent = selectedSubcategory;
                } else if (selectedMainCategory) {
                    vehicleCategoryName.textContent = selectedMainCategory;
                }
            }
        }
        
        // Actualizar título de inmuebles
        if (realestateDetails) {
            const realestateCategoryName = realestateDetails.querySelector('.dynamic-category-name');
            if (realestateCategoryName) {
                if (selectedSubcategory && selectedSubcategory.trim() !== '') {
                    realestateCategoryName.textContent = selectedSubcategory;
                } else if (selectedMainCategory) {
                    realestateCategoryName.textContent = selectedMainCategory;
                }
            }
        }
    }

    // Función para manejar cambio de subcategoría (compartida)
    function handleSubcategoryChange(selectElement) {
        selectedSubcategory = selectElement.value;
        console.log('Subcategory changed to:', selectedSubcategory);
        console.log('Main category is:', selectedMainCategory);
        
        // Actualizar el nombre dinámico en los títulos de especificaciones
        updateDynamicCategoryNames();
        
        if (selectedMainCategory.toLowerCase().includes('electrónica')) {
            console.log('Main category is Electrónica. Calling showElectronicsFields.');
            showElectronicsFields();
        } else if (selectedMainCategory.toLowerCase().includes('hogar') || selectedMainCategory.toLowerCase().includes('mueble')) {
            console.log('Main category is Hogar y Muebles. Calling showHomeFurnitureFields.');
            showHomeFurnitureFields();
        } else if (selectedMainCategory.toLowerCase().includes('moda') || selectedMainCategory.toLowerCase().includes('belleza') || selectedMainCategory.toLowerCase().includes('ropa')) {
            console.log('Main category is Moda y Belleza. Calling showFashionFields.');
            showFashionFields();
        } else if (selectedMainCategory.toLowerCase().includes('deportes') || selectedMainCategory.toLowerCase().includes('hobbies')) {
            console.log('Main category is Deportes y Hobbies. Calling showSportsFields.');
            showSportsFields();
        } else if (selectedMainCategory.toLowerCase().includes('mascota')) {
            console.log('Main category is Mascotas. Calling showPetsFields.');
            showPetsFields();
        } else if (selectedMainCategory.toLowerCase().includes('servicio')) {
            console.log('Main category is Servicios. Calling showServicesFields.');
            showServicesFields();
        } else if (selectedMainCategory.toLowerCase().includes('negocio')) {
            console.log('Main category is Negocios. Calling showBusinessFields.');
            showBusinessFields();
        } else if (selectedMainCategory.toLowerCase().includes('comunidad')) {
            console.log('Main category is Comunidad. Calling showCommunityFields.');
            showCommunityFields();
        } else {
            console.log('Main category does not have dynamic fields.');
        }
    }

    // Event listener para subcategoría del Paso 1
    if (subcategorySelect) {
        subcategorySelect.addEventListener('change', function() {
            handleSubcategoryChange(this);
        });
    }

    // Event listener para subcategoría del Paso 4 (unificado)
    if (subcategorySelectStep4) {
        subcategorySelectStep4.addEventListener('change', function() {
            handleSubcategoryChange(this);
        });
    }

    // --- LÓGICA DE UBICACIÓN ---
    // Variable para controlar si el mapa ya está inicializado
    let mapInitialized = false;
    let currentProvince = '';

    // Función para inicializar y mostrar el mapa
    async function initializeAndShowMap(province) {
        const mapContainer = document.getElementById('map-container');
        currentProvince = province;
        
        try {
            // Cargar la API de Google Maps si no está cargada
            if (!mapInitialized) {
                await mapsIntegration.loadMapsAPI();
                mapsIntegration.initMap('province-map', {
                    zoom: 10
                });
                mapInitialized = true;
                
                // Inicializar campo de búsqueda de direcciones
                await mapsIntegration.initSearchBox('location-search');
                
                // Configurar callback para actualizar info de ubicación
                mapsIntegration.onLocationSelectCallback = (location) => {
                    mapsIntegration.showLocationInfo(location);
                };
            }
            
            // Mostrar la provincia en el mapa
            mapsIntegration.showProvinceOnMap(province);
            
            // Mostrar el contenedor del mapa
            if (mapContainer) {
                mapContainer.style.display = 'block';
            }
            
            console.log('Mapa mostrado para:', province);
        } catch (error) {
            console.error('Error al mostrar el mapa:', error);
        }
    }

    // Función para mostrar el distrito en el mapa
    async function showDistrictOnMap() {
        const provinceSelect = document.getElementById('province-step4');
        const districtSelect = document.getElementById('district-step4');
        
        if (!provinceSelect || !districtSelect) return;
        
        const province = provinceSelect.value;
        const district = districtSelect.value;
        
        if (district && province) {
            try {
                if (!mapInitialized) {
                    await mapsIntegration.loadMapsAPI();
                    mapsIntegration.initMap('province-map', { zoom: 10 });
                    mapInitialized = true;
                    
                    // Inicializar campo de búsqueda de direcciones
                    await mapsIntegration.initSearchBox('location-search');
                    
                    // Configurar callback para actualizar info de ubicación
                    mapsIntegration.onLocationSelectCallback = (location) => {
                        mapsIntegration.showLocationInfo(location);
                    };
                }
                
                mapsIntegration.showDistrictOnMap(province, district);
                console.log('Mapa mostrado para:', district, province);
            } catch (error) {
                console.error('Error al mostrar el distrito:', error);
            }
        }
    }

    // Función para manejar cambio de provincia (compartida)
    function handleProvinceChange(selectElement, districtGroupEl, districtSelectEl) {
        const province = selectElement.value;
        console.log('Province changed to:', province);
        
        const districts = districtsByProvince[province] || [];
        if (districts.length > 0) {
            districtSelectEl.innerHTML = '<option value="">Selecciona un distrito</option>';
            districts.forEach(district => {
                const option = document.createElement('option');
                option.value = district;
                option.textContent = district;
                districtSelectEl.appendChild(option);
            });
            districtGroupEl.style.display = 'block';
        } else {
            districtGroupEl.style.display = 'none';
            districtSelectEl.innerHTML = '';
        }
        
        // === MOSTRAR EL MAPA CUANDO SE SELECCIONA UNA PROVINCIA ===
        const mapContainer = document.getElementById('map-container');
        if (province) {
            initializeAndShowMap(province);
        } else {
            if (mapContainer) {
                mapContainer.style.display = 'none';
            }
            mapsIntegration.hideMap();
        }
    }

    // Event listener para provincia del Paso 2
    if (provinceSelect) {
        provinceSelect.addEventListener('change', function() {
            handleProvinceChange(this, districtGroup, districtSelect);
        });
    }

    // Event listener para provincia del Paso 4 (unificado)
    if (provinceSelectStep4) {
        provinceSelectStep4.addEventListener('change', function() {
            handleProvinceChange(this, districtGroupStep4, districtSelectStep4);
        });
    }

    // Event listener para distrito del Paso 4 (unificado)
    if (districtSelectStep4) {
        districtSelectStep4.addEventListener('change', function() {
            showDistrictOnMap();
        });
    }

    // REMOVER EVENT LISTENER DUPLICADO si existe
    // Verificar que no haya otro addEventListener llamando a showElectronicsFields

window.previewCoverImage = function(event) {
    const file = event.target.files[0];
    const previewContainer = document.getElementById('cover-image-preview');
    const fileNameSpan = document.getElementById('cover-image-name');
    const publishBtn = document.getElementById('publish-ad-btn');
    
    if (!file) {
        // Reset: restaurar borde discontinuo verde cuando no hay imagen
        previewContainer.style.border = '2px dashed #D1D5DB';
        previewContainer.style.background = 'transparent';
        return;
    }
    
    // 1. Actualizar nombre del archivo
    if (fileNameSpan) fileNameSpan.textContent = file.name;
    
    // 2. Validar que sea imagen
    if (!file.type.startsWith('image/')) {
        alert('Por favor, selecciona un archivo de imagen válido.');
        return;
    }
    
    // 3. Crear el preview
    const reader = new FileReader();
    reader.onload = function(e) {
        // Quitar borde discontinuo verde y poner gris sólido
        previewContainer.style.border = '1px solid #ddd';
        // Fondo transparente o blanco puro
        previewContainer.style.background = 'transparent';
        previewContainer.style.padding = '10px';
        previewContainer.style.display = 'block';
        previewContainer.innerHTML = `
            <img src="${e.target.result}" 
                 style="max-height: 200px; width: auto; display: block; margin: 0 auto; border-radius: 8px; border: 2px dashed #D1D5DB;">
        `;
        
        // 4. Activar el botón de publicar
        if (publishBtn) {
            publishBtn.disabled = false;
            publishBtn.style.opacity = '1';
            publishBtn.style.cursor = 'pointer';
        }
        console.log('✅ Vista previa de portada cargada con éxito');
    };
    reader.readAsDataURL(file);
};

    // =======================================================
    // === BLOQUE DE GESTOR DE IMÁGENES (VERSIÓN FINAL) ===
    // =======================================================

    let galleryFiles = [];
    // Exponer galleryFiles para que form-logic.js pueda acceder
    window.galleryFiles = galleryFiles;
    // const MAX_FILES = 10; // Ahora se define por el plan

    // 1. FUNCIÓN DE RENDERIZADO (CORREGIDA)
    const renderPreviews = () => {
        galleryPreviewContainer.innerHTML = '';
        galleryFiles.forEach((file, index) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const wrapper = document.createElement('div');
                // La clase que SÍ está en nuestro CSS
                wrapper.className = 'gallery-preview-item image-preview'; // Usar la clase del CSS

                wrapper.innerHTML = `
                    <img src="${e.target.result}" class="gallery-img" style="max-width: 100px; max-height: 100px; object-fit: cover; border-radius: 8px;">
                    <button type="button" class="delete-image-btn" data-index="${index}"><i class="fas fa-times-circle"></i></button>
                `;
                galleryPreviewContainer.appendChild(wrapper);
            };
            reader.readAsDataURL(file);
        });
    };

    // 2. FUNCIÓN PARA AÑADIR ARCHIVOS (AHORA VÁLIDA EL LOTE Y CADA ARCHIVO)
    const addFiles = (newFiles) => {
        // 1. OBTENER PLAN SELECCIONADO - Primero sessionStorage, luego el radio button
        let selectedPlan = sessionStorage.getItem('selectedPlan');
        if (!selectedPlan) {
            selectedPlan = document.querySelector('input[name="plan"]:checked')?.value || 'free';
        }

        const limits = {
            'free': 5,
            'basico': 10,
            'premium': 15,
            'destacado': 20
        };
        const maxAllowed = limits[selectedPlan];

        const filesArray = Array.from(newFiles);
        const currentImagesCount = galleryFiles.length; // Usar el array REAL
        const totalImagesAfterAdd = currentImagesCount + filesArray.length;

        // 2. VALIDACIÓN DEL LOTE COMPLETO
        if (totalImagesAfterAdd > maxAllowed) {
            // Calcular cuántas fotos se pueden añadir realmente
            const availableSlots = maxAllowed - currentImagesCount;

            alert(`⚠️ LÍMITE EXCEDIDO\n\nPlan ${selectedPlan.toUpperCase()}: máximo ${maxAllowed} fotos\nYa tienes: ${currentImagesCount}\nIntentas agregar: ${filesArray.length}\n\nSolo se añadirán las primeras ${availableSlots} fotos, si hay espacio.`);

            // Si no hay slots disponibles, simplemente salir
            if (availableSlots <= 0) return;

            // Si hay slots, truncar la matriz de archivos a añadir
            const filesToProcess = filesArray.slice(0, availableSlots);

            // Procesar solo los archivos que caben
            filesToProcess.forEach(file => {
                galleryFiles.push(file);
            });

        } else {
            // Si el lote completo cabe, añadir todos
            filesArray.forEach(file => {
                galleryFiles.push(file);
            });
        }

        renderPreviews();
    };

    // 3. EVENT LISTENERS (CORREGIDOS Y COMPLETOS)
    if (galleryDropArea && galleryImagesInput && galleryPreviewContainer) {

        // Abrir selector de archivos al hacer clic
        galleryDropArea.addEventListener('click', () => galleryImagesInput.click());

        // VALIDACIÓN ANTES DE AGREGAR - Bloquear si excede el límite
        galleryImagesInput.addEventListener('change', function(e) {
            // Obtener plan desde sessionStorage primero
            let selectedPlan = sessionStorage.getItem('selectedPlan');
            if (!selectedPlan) {
                selectedPlan = document.querySelector('input[name="plan"]:checked')?.value || 'free';
            }
            const limits = {'free': 5, 'basico': 10, 'premium': 15, 'destacado': 20};
            const maxAllowed = limits[selectedPlan];
            const filesSelected = this.files.length;
            const currentImagesCount = galleryFiles.length;
            const totalAfterAdd = currentImagesCount + filesSelected;
            
            // BLOQUEO COMPLETO si excede
            if (totalAfterAdd > maxAllowed) {
                alert(`❌ LÍMITE EXCEDIDO\n\nPlan ${selectedPlan.toUpperCase()}: máximo ${maxAllowed} fotos\nYa tienes: ${currentImagesCount} fotos\nIntentas agregar: ${filesSelected} fotos\n\nNo se pueden agregar más fotos. Por favor selecciona un plan superior o reduce las fotos.`);
                this.value = ''; // Limpiar input
                return; // NO llamar a addFiles
            }
            
            // Si pasa la validación, agregar archivos
            addFiles(e.target.files);
            e.target.value = null; // Resetear para poder seleccionar el mismo archivo de nuevo
        });

        galleryPreviewContainer.addEventListener('click', (e) => {
            if (e.target.classList.contains('delete-image-btn') || e.target.closest('.delete-image-btn')) {
                const btn = e.target.closest('.delete-image-btn');
                const index = parseInt(btn.dataset.index, 10);
                galleryFiles.splice(index, 1); // Eliminar del array
                renderPreviews(); // Volver a renderizar
            }
        });

        // Drag and drop functionality
        galleryDropArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            galleryDropArea.classList.add('drag-over');
        });

        galleryDropArea.addEventListener('dragleave', () => {
            galleryDropArea.classList.remove('drag-over');
        });

        galleryDropArea.addEventListener('drop', (e) => {
            e.preventDefault();
            galleryDropArea.classList.remove('drag-over');
            addFiles(e.dataTransfer.files);
        });
    }

    // VALIDACIÓN ESTRICTA DE IMÁGENES POR PLAN
    const imageInput = document.getElementById('gallery-images-input'); // Changed from 'images' to 'gallery-images-input'
    if (imageInput) {
        imageInput.addEventListener('change', function(e) {
            // Obtener plan seleccionado
            let selectedPlan = sessionStorage.getItem('selectedPlan');
            if (!selectedPlan) {
                selectedPlan = document.querySelector('input[name="plan"]:checked')?.value || 'free';
            }
            
            // Límites por plan
            const limits = {
                'free': 5,
                'basico': 10,
                'premium': 15,
                'destacado': 20
            };
            
            const maxAllowed = limits[selectedPlan];
            const filesSelected = this.files.length;
            
            // BLOQUEO INMEDIATO si excede
            if (filesSelected > maxAllowed) {
                alert(`❌ LÍMITE EXCEDIDO\n\nPlan ${selectedPlan.toUpperCase()}: máximo ${maxAllowed} fotos\nSeleccionaste: ${filesSelected} fotos\n\nPor favor selecciona ${maxAllowed} o menos.`);
                
                // LIMPIAR INPUT Y PREVIEW
                this.value = '';
                
                // Limpiar previews existentes
                const previewContainer = document.getElementById('gallery-preview-container'); // Changed from '.image-preview-container'
                if (previewContainer) {
                    previewContainer.innerHTML = '';
                }
                
                return false;
            }
            
            // También verificar imágenes ya cargadas
            const existingPreviews = document.querySelectorAll('.gallery-preview-item').length; // Changed from '.image-preview'
            const totalImages = existingPreviews + filesSelected;
            
            if (totalImages > maxAllowed) {
                alert(`❌ Ya tienes ${existingPreviews} fotos.\nSolo puedes agregar ${maxAllowed - existingPreviews} más.`);
                this.value = '';
                return false;
            }
            
            // Si pasa validación, mostrar preview
            console.log(`✅ ${filesSelected} fotos válidas para plan ${selectedPlan}`);
            // Aquí llamar función de preview
        });
    }

    // TAMBIÉN actualizar límite cuando cambia el plan
    function updateImageLimit() {
        let selectedPlan = sessionStorage.getItem('selectedPlan');
        if (!selectedPlan) {
            selectedPlan = document.querySelector('input[name="plan"]:checked')?.value || 'free';
        }
        const limits = {'free': 5, 'basico': 10, 'premium': 15, 'destacado': 20};
        const maxFiles = limits[selectedPlan];
        
        const imageInput = document.getElementById('gallery-images-input'); // Changed from 'images'
        if (imageInput) {
            imageInput.setAttribute('max', maxFiles);
        }
        
        // Actualizar texto del contenedor de subida de imágenes (comentado - el límite se muestra en las tarjetas de plan)
        // const uploadLimitElement = document.getElementById('gallery-upload-limit');
        // if (uploadLimitElement) {
        //     uploadLimitElement.textContent = `Máximo ${maxFiles} imágenes, JPG o PNG`;
        // }
    }

    // =====================================================
    // MANEJADOR FINAL DE PLANES Y TOKENS (SIN ERRORES)
    // =====================================================

    // Inicializacion limpia
    // La función fue eliminada - ahora el flujo se maneja por el event listener de .plan-select-h
    document.querySelectorAll('.plan-select-h').forEach(label => {
        label.addEventListener('click', async (e) => {
            // Obtener la tarjeta completa
            const tarjeta = label.closest('.plan-card-h');
            if (!tarjeta) return;
            
            // Obtener el valor del plan desde el input radio dentro de esta tarjeta
            const radioInput = tarjeta.querySelector('input[name="plan"]');
            const selectedPlan = radioInput ? radioInput.value : null;
            
            if (!selectedPlan) return;
            
            console.log('Clic en Seleccionar - Plan:', selectedPlan);
            
            // Obtener el token de ESTA tarjeta especifica
            const tokenInput = tarjeta.querySelector('.plan-token-input');
            const tokenCode = tokenInput ? tokenInput.value.trim() : '';
            
            console.log('Token encontrado:', tokenCode);
            
            updateImageLimit();
            
            // Obtener usuario autenticado
            let user = null;
            try {
                const { data: { user: sessionUser } } = await supabase.auth.getUser();
                user = sessionUser;
            } catch (err) {
                user = null;
            }
            
            if (!user) {
                showLoginRequiredModal();
                return;
            }
            
            // SI ES PLAN FREE -> IR DIRECTO A DETALLES
            if (selectedPlan === 'free') {
                console.log('Plan gratuito, yendo al paso 2...');
                sessionStorage.setItem('selectedPlan', selectedPlan);
                navigateToStep(2);
                return;
            }
            
            // SI HAY TOKEN -> VALIDAR Y ACTIVAR
            if (tokenCode !== '') {
                console.log('Token detectado:', tokenCode);
                
                const buttonSpan = label.querySelector('.plan-button-h');
                const originalText = buttonSpan ? buttonSpan.textContent : 'Seleccionar';
                if (buttonSpan) {
                    buttonSpan.innerHTML = '<i class="fas fa-spinner fa-spin"></i>...';
                }
                
                const validationResult = await validatePromoToken(tokenCode, selectedPlan);
                
                if (!validationResult.success) {
                    showTokenMessageInCard(validationResult.message, false, selectedPlan);
                    if (buttonSpan) buttonSpan.textContent = originalText;
                    return;
                }
                
                console.log('Token valido, aplicando...');
                showTokenMessageInCard(validationResult.message, true, selectedPlan);
                
                const applyResult = await applyValidatedToken(validationResult.tokenData, user.id, selectedPlan, tokenCode);
                
                if (!applyResult.success) {
                    showTokenMessageInCard(applyResult.message, false, selectedPlan);
                    if (buttonSpan) buttonSpan.textContent = originalText;
                    return;
                }
                
                console.log('Token aplicado, navigateToStep(2)...');
                sessionStorage.setItem('selectedPlan', selectedPlan);
                sessionStorage.setItem('tokenApplied', 'true');
                sessionStorage.setItem('tokenPlanId', validationResult.tokenData.id);
                
                navigateToStep(2);
                return;
            }
            
            // NO HAY TOKEN Y ES PLAN DE PAGO -> REDIRIGIR A PAGO
            console.log('Sin token, flujo de pago...');
            sessionStorage.setItem('selectedPlan', selectedPlan);
            window.location.href = 'payment.html?plan=' + selectedPlan;
        });
    });
    
    // === FIN MANEJO DE TOKEN === - Actualizar límites Y navegar al paso 2
    // ELIMINADO: Este event listener interfería con la redirección a payment.html
    // El flujo correcto ahora es: seleccionar plan -> hacer clic en botón -> (si no token) payment.html

    // --- EVENT LISTENERS PARA BOTONES DE NAVEGACIÓN ---
    const continueBtn = document.getElementById('continue-to-details-btn');
    if (continueBtn) {
        continueBtn.addEventListener('click', async () => {
            // Obtener el plan seleccionado
            const selectedPlanInput = document.querySelector('input[name="plan"]:checked');
            
            if (!selectedPlanInput) {
                alert('Por favor, selecciona un plan para continuar.');
                return;
            }
            
            const selectedPlan = selectedPlanInput.value;
            
            // Obtener código del token
            const tokenInput = document.getElementById('promo-token-input');
            const tokenCode = tokenInput ? tokenInput.value.trim() : '';
            
            // Obtener usuario autenticado
            var user = null;
            try {
                const { data: { user: sessionUser } } = await supabase.auth.getUser();
                user = sessionUser;
            } catch (err) {
                console.log('Error al verificar sesion:', err.message);
                user = null;
            }
            
            if (!user) {
                showLoginRequiredModal();
                return;
            }
            
            // Si hay un token ingresado, procesarlo
            if (tokenCode !== '') {
                console.log('Token detectado:', tokenCode);
                
                // Mostrar indicador de carga
                continueBtn.disabled = true;
                continueBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Validando token...';
                
                // Validar el token
                const validationResult = await validatePromoToken(tokenCode, selectedPlan);
                
                if (!validationResult.success) {
                    showTokenMessage(validationResult.message, false);
                    continueBtn.disabled = false;
                    continueBtn.innerHTML = '<i class="fas fa-arrow-right"></i> Continuar';
                    return;
                }
                
                // Token válido - aplicar el token
                console.log('Token valido, aplicando...');
                showTokenMessage(validationResult.message, true);
                
                const applyResult = await applyValidatedToken(validationResult.tokenData, user.id, selectedPlan, tokenCode);
                
                if (!applyResult.success) {
                    showTokenMessage(applyResult.message, false);
                    continueBtn.disabled = false;
                    continueBtn.innerHTML = '<i class="fas fa-arrow-right"></i> Continuar';
                    return;
                }
                
                // Token aplicado exitosamente
                console.log('Token aplicado, redirigiendo a detalles...');
                sessionStorage.setItem('selectedPlan', selectedPlan);
                sessionStorage.setItem('tokenApplied', 'true');
                sessionStorage.setItem('tokenPlanId', validationResult.tokenData.id);
                
                navigateToStep(2);
                return;
            }
            
            // FLUJO NORMAL SIN TOKEN
            console.log('Sin token, flujo normal de pago...');
            
            sessionStorage.setItem('selectedPlan', selectedPlan);
            
            // Si es plan gratuito, ir directo a detalles
            if (selectedPlan === 'free' || selectedPlan === 'gratis') {
                console.log('Plan gratuito, yendo al paso 2...');
                navigateToStep(2);
                return;
            }
            
            // Si es plan pago, redirigir a payment.html
            console.log('Plan de pago, redirigiendo a payment...');
            window.location.href = 'payment.html?plan=' + selectedPlan;
        });
    }

// =====================================================
// BLOQUE FINAL: NAVEGACIÓN Y MANEJO DE PLANES
// =====================================================

// Función para manejar los botones de selección de plan
// Esta función fue eliminada - hay duplicación. Usar la versión en línea 2555

// =====================================================
// DEFINICIÓN DE VIGENCIAS Y MANEJADOR DE PLANES
// =====================================================

const VIGENCIA_PLANES = {
    'free': 15,
    'bronce': 30,
    'plata': 30,
    'oro': 45,
    'top': 60
};

// Función eliminada: inertializarManejadorPlanes() - ahora el flujo se maneja en el event listener de .plan-select-h
// Esto evita conflictos de event listeners duplicados

// Inicializar cuando el DOM esté listo
// Nota: La lógica de selección de planes ahora está manejada por el event listener de .plan-select-h

// =====================================================
// EXPORTAR FUNCIONES AL OBJETO GLOBAL (para tipo=module)
// =====================================================
// window.inicializarManejadorPlanes ya no existe - la lógica está en el event listener de .plan-select-h
window.initializePublishPage = initializePublishPage;
window.updatePlanRestrictions = updatePlanRestrictions;
}

// =====================================================
// BOTÓN ATRÁS: REFRESH COMPLETO DE LA PÁGINA
// =====================================================
// El 'true' al final hace que este código se ejecute ANTES que cualquier otro script
document.addEventListener('click', function(e) {
    const botonAtras = e.target.closest('.back-btn');
    
    if (botonAtras) {
        console.log('🔄 REFRESH COMPLETO: Recargando página para limpiar toda la memoria...');
        // Forzar refresh completo de la página (como F5)
        location.reload();
    }
}, true); // <--- ESTE 'true' ES LA CLAVE DEL ÉXITO. DA PRIORIDAD MÁXIMA.




