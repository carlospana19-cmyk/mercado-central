import {esc} from './utilidades-ui.js';
const msg={created:'Cuenta creada. El vendedor puede iniciar sesión con el correo y la contraseña temporal que le entregaste.',enabled:'CRM habilitado.',updated:'Acceso actualizado.',duplicate:'El correo o la cuenta ya existe. Usa la opción de habilitar usuario existente.',invalid:'Revisa los datos y la confirmación del correo.',forbidden:'Acceso no autorizado.',provision_failed:'No se pudo completar el alta. Consulta el estado antes de reintentar.',server_error:'No se pudo completar la operación.',unauthorized:'Inicia sesión de nuevo.'};
export function createAdminCRM({supabase,doc,isAuthorized,afterChange=()=>{}}){
 const $=id=>doc.getElementById(id), say=(text,id='crm-create-status')=>{const e=$(id);if(e)e.textContent=text};
 let busy=false;
 async function count(){if(!isAuthorized())return;const r=await supabase.from('crm_memberships').select('user_id',{head:true,count:'exact'}).eq('active',true);if($('stat-crm'))$('stat-crm').textContent=r.error?'—':String(r.count??0)}
 async function load(){
  if(!isAuthorized())return;
  say('Cargando cuentas…','crm-list-status');
  const [r,u]=await Promise.all([supabase.from('crm_memberships').select('user_id,business_name,email,active,must_change_password').order('created_at',{ascending:false}),supabase.rpc('fn_admin_usuarios')]);
  if(r.error){say('CRM no disponible. Comprueba la configuración.','crm-list-status');return}
  const ids=new Set(r.data.map(x=>x.user_id));
  const select=$('crm-existing');select.replaceChildren(new Option('Selecciona un usuario',''));
  if(!u.error)for(const a of u.data??[])if(!a.is_admin&&!ids.has(a.id)&&a.email)select.add(new Option((a.nombre_negocio||a.nombre_completo||a.email)+' · '+a.email,a.id));
  $('crm-accounts').innerHTML=r.data.map(a=>`<article class="report-card"><h3>${esc(a.business_name)}</h3><p>${esc(a.email)}</p><p>${a.active?(a.must_change_password?'Pendiente de cambiar contraseña':'Activo'):'Suspendido'}</p><button type="button" class="btn btn-sm" data-crm-id="${esc(a.user_id)}" data-active="${!a.active}">${a.active?'Deshabilitar CRM':'Reactivar CRM'}</button></article>`).join('');
  say(r.data.length?'':'No hay cuentas comerciales.','crm-list-status');await count();
 }
 async function call(payload){
  if(!isAuthorized()||busy)return false;busy=true;
  try{
   const {data,error}=await supabase.functions.invoke('crm-account',{body:payload});
   let code=data?.code;
   if(error){try{code=(await error.context?.json())?.code}catch{}}
   const ok=!error&&['created','enabled','updated'].includes(code);
   say(msg[code]||msg.server_error);
   if(ok){await load();await afterChange()}
   return ok;
  }catch{say(msg.server_error);return false}finally{busy=false}
 }
 $('crm-generate')?.addEventListener('click',()=>{const bytes=crypto.getRandomValues(new Uint8Array(18));$('crm-password').value='Mc!'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');$('crm-password').type='text';});
 $('crm-create')?.addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget,d=new FormData(f),button=f.querySelector('[type=submit]');button.disabled=true;
  try{const ok=await call({action:'create',name:d.get('name'),business:d.get('business'),email:d.get('email'),password:d.get('password'),verified:d.get('verified')==='on'});if(ok)f.reset()}
  finally{$('crm-password').value='';$('crm-password').type='password';button.disabled=false}
 });
 $('crm-enable')?.addEventListener('submit',async e=>{e.preventDefault();if(confirm('¿Habilitar CRM para este usuario sin cambiar su contraseña?'))await call({action:'enable',userId:$('crm-existing').value})});
 $('crm-accounts')?.addEventListener('click',async e=>{const b=e.target.closest('[data-crm-id]');if(b&&confirm('¿Cambiar acceso a este CRM? Los contactos se conservan.'))await call({action:'set_active',userId:b.dataset.crmId,active:b.dataset.active==='true'})});
 return {load,count};
}
