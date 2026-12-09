// AppConfig.js - LA ÚNICA FUENTE DE VERDAD

// ⭐ REDES SOCIALES OFICIALES (PARTE 0) — ÚNICA FUENTE DE VERDAD para todo el proyecto.
// El footer y cualquier referencia a perfiles sociales de Mercados Central leen de esta constante.
// No duplicar ni inventar otras URLs.
export const REDES_SOCIALES = {
    instagram: 'https://www.instagram.com/mercadoscentral',
    facebook: 'https://www.facebook.com/mercadoscentral'
};

// Contacto de ventas (activación de planes por WhatsApp). Única fuente de verdad en JS.
export const CONTACTO_VENTAS = {
    whatsapp: '50763770057',
    etiqueta: '+507 6377-0057'
};

export const APP_CONFIG = {
    SENTRY_LOADER_KEY: 'a8c7a85a5b23ad919a46a8b8018c03f8',
    VERSION: '1.0.0', // subir en cada deploy relevante

    PLAN_LIMITS: {
        'free': { 
            maxFotos: 5, 
            price: 0,
            label: 'Gratis',
            hasVideo: false,
            priority: 0 
        },
        'basico': { 
            maxFotos: 10, 
            price: 10,
            label: 'Básico',
            hasVideo: false,
            priority: 1 
        },
        'premium': { 
            maxFotos: 15, 
            price: 20,
            label: 'Premium',
            hasVideo: false,
            priority: 2 
        },
        'destacado': { 
            maxFotos: 20, 
            price: 30,
            label: 'Destacado',
            hasVideo: true,
            priority: 3 
        }
    },

    // ⭐ REDES SOCIALES OFICIALES (referencia a la constante exportada arriba)
    REDES_SOCIALES,
    
    // ⭐ TOP 3 ATRIBUTOS PRIORITARIOS POR CATEGORÍA (para tarjetas index/results)
    // Usado por UIComponents.renderAttributes() - exactamente 3 por categoría
    CATEGORY_ATTRIBUTES: {
        // 1. Vehículos ⭐
        1: ['marca', 'anio', 'kilometraje'],
        
        // 2. Inmuebles ⭐  
        2: ['m2', 'habitaciones', 'banos'],
        
        // 3. Electrónica ⭐
        3: ['marca', 'modelo', 'almacenamiento'],
        
        // 4. Hogar y Muebles ⭐
        4: ['tipo_electrodomestico', 'tipo_mueble', 'marca'],
        
        // 5. Moda y Belleza ⭐
        5: ['talla', 'marca', 'color'],
        
        // 6. Deportes y Hobbies ⭐
        6: ['tipo_bicicleta', 'tipo_instrumento', 'marca'],
        
        // 7. Mascotas ⭐
        7: ['raza', 'edad_mascota', 'genero'],
        
        // 8. Servicios ⭐
        8: ['tipo_servicio', 'modalidad', 'experiencia'],
        
        // 9. Negocios ⭐
        9: ['tipo_negocio', 'razon_venta', 'condicion'],
        
        // 10. Comunidad ⭐ (SOLICITADO)
        10: ['tipo_evento', 'tipo_clase', 'modalidad'],
        
        // Fallback genérico
        default: ['marca', 'condicion', 'precio']
    }
};

// Exponer al objeto window para compatibilidad
if (typeof window !== 'undefined') {
    window.APP_CONFIG = APP_CONFIG;
    window.REDES_SOCIALES = REDES_SOCIALES;
    console.log('✅ AppConfig cargado con TOP 3 por categoría:', APP_CONFIG.CATEGORY_ATTRIBUTES);
}

