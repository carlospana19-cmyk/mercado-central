import { destacadoVigente, planVigente } from './utilidades-ui.js'
export const RESULTS_PER_PAGE = 12
export function orderResults(products) {
    return products.sort((a, b) => {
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
}
