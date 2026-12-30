import { esc } from './utilidades-ui.js';

const PAGE_SIZE = 25;
const statuses = {pendiente:'Pendiente', revisado:'Revisado', descartado:'Descartado'};
const reasons = {fraude:'Posible fraude o estafa', contenido_inapropiado:'Contenido inapropiado u ofensivo',
    producto_prohibido:'Producto o servicio prohibido', informacion_falsa:'Información falsa o engañosa',
    spam:'Spam o anuncio repetido', otro:'Otro motivo'};
const validId = value => /^[1-9]\d{0,18}$/.test(String(value ?? ''));
const validUuid = value => /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(String(value ?? ''));

export function reportCardHTML(report) {
    const ad = Array.isArray(report.anuncio) ? report.anuncio[0] : report.anuncio;
    const owner = ad?.user_id || (!report.anuncio_id ? report.usuario_reportado_id : null);
    const profile = Array.isArray(ad?.profiles) ? ad.profiles[0] : ad?.profiles;
    const ownerName = profile?.nombre_negocio || profile?.nombre_completo || owner;
    const title = ad?.titulo || (report.anuncio_id ? 'Anuncio no disponible' : 'Reporte de usuario');
    const date = new Date(report.created_at);
    const formatted = Number.isFinite(date.getTime()) ?
        new Intl.DateTimeFormat('es-PA',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Panama'}).format(date) : '—';
    const id = validId(report.id) ? String(report.id) : '';
    return `<article class="report-card">
      <div class="report-top"><span class="report-state report-state-${esc(statuses[report.estado] ? report.estado : 'otro')}">${esc(statuses[report.estado] || 'Desconocido')}</span><time>${esc(formatted)}</time></div>
      <h3>${esc(title)}</h3>
      <p class="report-reason">${esc(reasons[report.motivo] || 'Otro motivo')}</p>
      <p class="report-detail">${esc(report.detalle || 'Sin detalle adicional')}</p>
      <div class="report-meta">
        <span>Reporte #${esc(id || '—')}</span>
        ${validId(report.anuncio_id) ? `<span>Anuncio #${esc(report.anuncio_id)}${ad ? (ad.activo ? ' · Activo' : ' · Inactivo') : ''}</span>` : ''}
        ${owner && validUuid(owner) ? `<span>Usuario reportado: <a href="/perfil-vendedor.html?id=${encodeURIComponent(owner)}" target="_blank" rel="noopener noreferrer">${esc(ownerName)}</a></span>` : ''}
        ${validUuid(report.reporter_id) ? `<span>Reportado por: ${esc(report.reporter_id)}</span>` : ''}
      </div>
      <div class="report-actions">
        ${validId(report.anuncio_id) ? `<a class="btn btn-sm" href="/detalle-producto.html?id=${encodeURIComponent(report.anuncio_id)}" target="_blank" rel="noopener noreferrer">Ver anuncio</a>` : ''}
        ${id && report.estado === 'pendiente' ? `<button class="btn btn-sm" type="button" data-report-id="${id}" data-report-state="revisado">Marcar revisado</button><button class="btn btn-sm btn-danger" type="button" data-report-id="${id}" data-report-state="descartado">Descartar reporte</button>` : ''}
      </div>
    </article>`;
}

export function createAdminModeration({supabase,doc,isAuthorized,confirmAction=message=>window.confirm(message)}) {
    const byId = id => doc.getElementById(id);
    const value = id => byId(id)?.value;
    const list = byId('report-list');
    const status = byId('report-status');
    let page = 0, count = 0, sequence = 0, countSequence = 0, updating = false;
    const say = message => { if (status) status.textContent = message; };
    const pagination = total => {
        count = total;
        if (byId('report-prev')) byId('report-prev').disabled = page === 0;
        if (byId('report-next')) byId('report-next').disabled = (page+1)*PAGE_SIZE >= count;
        if (byId('report-page')) byId('report-page').textContent = `${count ? page*PAGE_SIZE+1 : 0}–${Math.min((page+1)*PAGE_SIZE,count)} / ${count}`;
    };
    async function refreshCount() {
        if (!isAuthorized()) return;
        const seq = ++countSequence;
        const stat = byId('stat-reportes');
        if (!stat) return;
        try {
            const result = await supabase.from('reportes').select('id',{count:'exact',head:true}).eq('estado','pendiente');
            if (result.error || !Number.isInteger(result.count)) throw new Error('count');
            if (seq === countSequence) stat.textContent = String(result.count);
        } catch { if (seq === countSequence) stat.textContent = '—'; }
    }
    async function load({reset=false}={}) {
        if (!isAuthorized() || !list) return;
        if (reset) page=0;
        const seq=++sequence, filter=value('report-filter') || 'pendiente';
        say('Cargando reportes…');
        list.innerHTML='';
        try {
            let query=supabase.from('reportes').select(
                'id,reporter_id,anuncio_id,usuario_reportado_id,motivo,detalle,estado,created_at,anuncio:anuncios!reportes_anuncio_id_fkey(id,titulo,activo,user_id,profiles(nombre_negocio,nombre_completo))',
                {count:'exact'});
            if (Object.hasOwn(statuses,filter)) query=query.eq('estado',filter);
            const result=await query.order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*PAGE_SIZE,(page+1)*PAGE_SIZE-1);
            if (seq!==sequence) return;
            if (result.error || !Array.isArray(result.data) || !Number.isInteger(result.count)) throw new Error('load');
            if (!result.data.length && page>0) { page--; return load(); }
            list.innerHTML=result.data.map(reportCardHTML).join('');
            pagination(result.count);
            say(result.data.length ? '' : 'No hay reportes en este estado.');
        } catch {
            if (seq!==sequence) return;
            list.innerHTML='';
            pagination(0);
            say('No se pudieron cargar los reportes. Reintenta.');
        }
    }
    async function resolve(id, nextState) {
        if (!isAuthorized() || updating || !validId(id) || !['revisado','descartado'].includes(nextState)) return false;
        if (!confirmAction(nextState==='descartado' ? '¿Descartar este reporte?' : '¿Marcar este reporte como revisado?')) return false;
        updating=true;
        let changed=false;
        try {
            const {data,error}=await supabase.from('reportes').update({estado:nextState})
                .eq('id',String(id)).eq('estado','pendiente').select('id').maybeSingle();
            if (error) throw error;
            changed=Boolean(data);
            await Promise.all([load(),refreshCount()]);
            say(changed ? 'Estado del reporte actualizado.' : 'Este reporte ya cambió de estado. Se actualizó la lista.');
        } catch { say('No se pudo actualizar el reporte. Reintenta.'); }
        finally { updating=false; }
        return changed;
    }
    byId('report-filter')?.addEventListener('change',()=>load({reset:true}));
    byId('report-refresh')?.addEventListener('click',()=>{load({reset:true});refreshCount();});
    byId('report-prev')?.addEventListener('click',()=>{if(page>0){page--;load();}});
    byId('report-next')?.addEventListener('click',()=>{if((page+1)*PAGE_SIZE<count){page++;load();}});
    list?.addEventListener('click',async e=>{
        const btn=e.target.closest('[data-report-id][data-report-state]');
        if(!btn || btn.disabled) return;
        btn.disabled=true;
        try {await resolve(btn.dataset.reportId,btn.dataset.reportState);}
        finally {btn.disabled=false;}
    });
    return {load,refreshCount,resolve};
}
