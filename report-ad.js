import { supabase } from './supabase-client.js';

const motivos = [
    ['fraude', 'Posible fraude o estafa'],
    ['contenido_inapropiado', 'Contenido inapropiado u ofensivo'],
    ['producto_prohibido', 'Producto o servicio prohibido'],
    ['informacion_falsa', 'Información falsa o engañosa'],
    ['spam', 'Spam o anuncio repetido'],
    ['otro', 'Otro motivo']
];

export function initReportAd(ad) {
    const host = document.getElementById('report-ad');
    if (!host || host.children.length) return;
    host.innerHTML = `
        <button type="button">Reportar anuncio</button>
        <dialog aria-labelledby="report-title">
          <form method="dialog">
            <h3 id="report-title">Reportar anuncio</h3>
            <label>Motivo <select name="motivo" required><option value="">Selecciona un motivo</option></select></label>
            <label>Detalle opcional <textarea name="detalle" maxlength="500"></textarea></label>
            <p role="status"></p>
            <button type="button" data-cancel>Cancelar</button>
            <button type="submit">Enviar reporte</button>
          </form>
        </dialog>`;
    const dialog = host.querySelector('dialog');
    const form = dialog.querySelector('form');
    const send = form.querySelector('[type=submit]');
    const status = form.querySelector('[role=status]');
    const select = form.elements.namedItem('motivo');
    for (const [value, label] of motivos) select.add(new Option(label, value));
    host.querySelector('button').addEventListener('click', () => {
        if (!dialog.open) dialog.showModal();
    });
    form.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (send.disabled || !form.reportValidity()) return;
        send.disabled = true;
        try {
            const {data, error: authError} = await supabase.auth.getUser();
            if (!data?.user && (!authError || authError.status === 401 || authError.name === 'AuthSessionMissingError')) {
                window.location.href = '/login.html?redirect=' +
                    encodeURIComponent(location.pathname + location.search);
                return;
            }
            if (authError || !data?.user) throw authError || new Error();
            const fields = new FormData(form);
            const {error} = await supabase.from('reportes').insert({
                reporter_id: data.user.id,
                anuncio_id: ad.id,
                usuario_reportado_id: ad.user_id,
                motivo: fields.get('motivo'),
                detalle: String(fields.get('detalle') || '').trim() || null
            });
            if (error && error.code !== '23505') throw error;
            status.textContent = error ? 'Ya reportaste este anuncio.' : 'Reporte enviado.';
            form.reset();
        } catch {
            status.textContent = 'No se pudo enviar el reporte. Intenta de nuevo.';
        } finally {
            send.disabled = false;
        }
    });
}
