import {esc} from './utilidades-ui.js';
const stages={new:'Nuevo',contacted:'Contactado',negotiating:'En negociación',won:'Venta cerrada',lost:'No concretada'};
export function portfolioCard(c,canTransfer,canRestore=true){
 return `<article class="report-card"><h3>${esc(c.name)}</h3><p>${esc(stages[c.stage]||'Sin etapa')}${c.archived_at?' · Archivado':''}</p><p>Teléfono: ${esc(c.phone||'—')} · Correo: ${esc(c.email||'—')}</p><p>Interés: ${esc(c.interest||'—')} · Presupuesto: ${c.budget!=null?'$'+esc(c.budget):'—'}</p><p>Seguimiento: ${esc(c.followup_date||'—')} · Vencimiento: ${esc(c.expiration_date||'—')}</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">Notas: ${esc(c.notes||'—')}</p>${canTransfer?`<button type="button" class="btn btn-sm" data-transfer-contact="${esc(c.id)}">Transferir esta ficha</button>`:''}${c.archived_at&&canRestore?` <button type="button" class="btn btn-sm" data-restore-contact="${esc(c.id)}">Restaurar ficha</button>`:''}</article>`;
}
export function createCompanyPortfolio({supabase,doc,isAuthorized,confirmAction=message=>window.confirm(message)}){
 const $=id=>doc.getElementById(id),source=$('crm-portfolio-source'),target=$('crm-portfolio-target'),list=$('crm-portfolio-list');
 let accounts=[],page=0,count=0,rows=[],sequence=0,busy=false;
 const say=x=>{$('crm-portfolio-status').textContent=x};
 const sourceId=()=>source.value==='unassigned'?null:source.value;
 const sourceAllowed=()=>source.value==='unassigned'||accounts.some(a=>a.user_id===source.value&&!a.active);
 const destinations=()=>accounts.filter(a=>a.active&&!a.must_change_password&&a.user_id!==source.value);
 function controls(){
  const allowed=sourceAllowed()&&destinations().some(a=>a.user_id===target.value)&&!busy;
  $('crm-transfer-all').disabled=!allowed||count===0;
  list.innerHTML=rows.map(c=>portfolioCard(c,allowed,!busy)).join('');
  $('crm-portfolio-prev').disabled=busy||page===0;$('crm-portfolio-next').disabled=busy||(page+1)*25>=count;
  $('crm-portfolio-page').textContent=count? (page*25+1)+'–'+Math.min((page+1)*25,count)+' de '+count:'0 fichas';
 }
 function fillTarget(){const previous=target.value;target.replaceChildren(new Option('Selecciona un colaborador activo',''));for(const a of destinations())target.add(new Option(a.email,a.user_id));target.value=destinations().some(a=>a.user_id===previous)?previous:'';target.disabled=!sourceAllowed()||!destinations().length;}
 async function load(reset=false){
  if(!isAuthorized())return;if(reset)page=0;const seq=++sequence;rows=[];count=0;controls();
  if(!source.value){say('Selecciona una cartera.');return}
  say('Cargando cartera…');
  try{const {data,error}=await supabase.functions.invoke('crm-account',{body:{action:'list_contacts',source:sourceId(),page}});if(seq!==sequence)return;if(error||data?.code!=='contacts'||!Array.isArray(data.contacts))throw Error('list');
   rows=data.contacts;count=data.count??0;if(!rows.length&&page>0){page--;return load()}controls();say(count?count+' fichas conservadas, incluidas las archivadas.':'No hay fichas en esta cartera.');
  }catch{if(seq===sequence)say('No se pudo consultar la cartera. Reintenta.')}
 }
 async function setAccounts(next){
  accounts=next;const previous=source.value;source.replaceChildren(new Option('Selecciona un colaborador',''),new Option('Sin asignar','unassigned'));for(const a of accounts)source.add(new Option(a.email+(a.active?' (activo)':' (deshabilitado)'),a.user_id));source.value=previous==='unassigned'||accounts.some(a=>a.user_id===previous)?previous:'';fillTarget();await load(true);
 }
 async function transfer(contact=null){
  if(!isAuthorized()||busy||!sourceAllowed()||!destinations().some(a=>a.user_id===target.value)||!count)return;
  const to=destinations().find(a=>a.user_id===target.value);
  if(!confirmAction('¿Transferir '+(contact?'esta ficha':'toda la cartera ('+count+' fichas)')+' a '+to.email+'? Se conservarán las notas y fechas.'))return;
  busy=true;controls();source.disabled=true;target.disabled=true;
  try{const {data,error}=await supabase.functions.invoke('crm-account',{body:{action:'transfer',source:sourceId(),target:to.user_id,contact}});if(error||data?.code!=='transferred')throw Error('transfer');await load(true);say(data.count+' fichas transferidas sin borrar sus datos.');}catch{say('No se pudo transferir. Comprueba que el origen siga deshabilitado y el destino esté activo.')}finally{busy=false;source.disabled=false;fillTarget();controls()}
 }
 async function restore(contact){
  if(!isAuthorized()||busy||!source.value||!confirmAction('¿Restaurar esta ficha archivada?'))return;
  busy=true;source.disabled=true;target.disabled=true;controls();
  try{const {data,error}=await supabase.functions.invoke('crm-account',{body:{action:'restore_contact',source:sourceId(),contact}});if(error||data?.code!=='restored')throw Error('restore');await load(true);say(data.restored?'Ficha restaurada.':'La ficha ya cambió de estado.');}catch{say('No se pudo restaurar.')}finally{busy=false;source.disabled=false;fillTarget();controls()}
 }
 source?.addEventListener('change',()=>{fillTarget();load(true)});target?.addEventListener('change',controls);
 $('crm-portfolio-refresh')?.addEventListener('click',()=>load(true));
 $('crm-portfolio-prev')?.addEventListener('click',()=>{if(page>0){page--;load()}});
 $('crm-portfolio-next')?.addEventListener('click',()=>{if((page+1)*25<count){page++;load()}});
 $('crm-transfer-all')?.addEventListener('click',()=>transfer());
 list?.addEventListener('click',e=>{const b=e.target.closest('[data-transfer-contact]');if(b)transfer(b.dataset.transferContact);else{const r=e.target.closest('[data-restore-contact]');if(r)restore(r.dataset.restoreContact)}});
 return {setAccounts,load,transfer};
}
