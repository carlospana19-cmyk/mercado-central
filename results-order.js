import { pesoPlan } from './utilidades-ui.js'
export const RESULTS_PER_PAGE = 12
export function orderResults(products) {
    return products.sort((a, b) => {
        // El plan efectivo es la fuente de jerarquía; los valores históricos
        // de plan_priority (0–3/1–4) no pueden invertir los niveles.
        const weightA = pesoPlan(a);
        const weightB = pesoPlan(b);

        // 1. Priorizar por peso comercial
        if (weightA !== weightB) {
            return weightB - weightA;
        }

        // 2. Desempate por fecha más reciente
        const dateA = new Date(a.created_at || a.fecha_publicacion || 0);
        const dateB = new Date(b.created_at || b.fecha_publicacion || 0);
        return (dateB - dateA || 0) || String(a.id).localeCompare(String(b.id), 'en', {numeric:true});
    });
}
