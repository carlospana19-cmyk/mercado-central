import {esc} from './utilidades-ui.js';
import {createCompanyPortfolio} from './admin-crm-portfolio.js';
const msg={created:'Cuenta creada. El usuario puede iniciar sesión con el correo y la contraseña temporal que le entregaste.',updated:'Acceso actualizado.',duplicate:'El correo ya está registrado. Utiliza un correo nuevo para tu equipo.',invalid:'Revisa los datos y la confirmación del correo.',forbidden:'Acceso no autorizado.',provision_failed:'No se pudo completar el alta. Consulta el estado antes de reintentar.',server_error:'No se pudo completar la operación.',unauthorized:'Inicia sesión de nuevo.'};
// Clipboard access is only triggered by an explicit click. If the browser denies it,
 // select the text for manual copying without falsely claiming success.
export async function copyTemporaryPassword(input,clipboard,doc){
 if(!input?.value)return false;
 try{if(clipboard?.writeText){await clipboard.writeText(input.value);return true}}catch{}
 const old=input.type;input.type='text';input.focus();input.select();input.setSelectionRange?.(0,input.value.length);
 try{if(doc.execCommand?.('copy')){input.type=old;return true}}catch{}
 return false;
}
export function createAdminCRM({supabase,doc,isAuthorized,afterChange=()=>{}}){
 const $=id=>doc.getElementById(id), say=(text,id='crm-create-status')=>{const e=$(id);if(e)e.textContent=text};
 let busy=false;
 const portfolio=createCompanyPortfolio({supabase,doc,isAuthorized});
 async function count(){if(!isAuthorized())return;const r=await supabase.from('crm_memberships').select('user_id',{head:true,count:'exact'}).eq('active',true);if($('stat-crm'))$('stat-crm').textContent=r.error?'—':String(r.count??0)}
 async function load(){
  if(!isAuthorized())return;
  say('Cargando cuentas…','crm-list-status');
  const r=await supabase.from('crm_memberships').select('user_id,email,active,must_change_password').order('created_at',{ascending:false});
  if(r.error){say('CRM no disponible. Comprueba la configuración.','crm-list-status');return}
  $('crm-accounts').innerHTML=r.data.map(a=>`<article class="report-card"><h3>${esc(a.email)}</h3><p>${a.active?(a.must_change_password?'Pendiente de cambiar contraseña':'Activo'):'Suspendido'}</p><button type="button" class="btn btn-sm" data-crm-id="${esc(a.user_id)}" data-active="${!a.active}">${a.active?'Deshabilitar CRM':'Reactivar CRM'}</button></article>`).join('');
  say(r.data.length?'':'No hay usuarios del equipo.','crm-list-status');await count();await portfolio.setAccounts(r.data);
 }
 async function call(payload){
  if(!isAuthorized()||busy)return false;busy=true;
  try{
   const {data,error}=await supabase.functions.invoke('crm-account',{body:payload});
   let code=data?.code;
   if(error){try{code=(await error.context?.json())?.code}catch{}}
   const ok=!error&&['created','updated'].includes(code);
   say(msg[code]||msg.server_error);
   if(ok){await load();await afterChange()}
   return ok;
  }catch{say(msg.server_error);return false}finally{busy=false}
 }
 const password=$('crm-password'),copy=$('crm-copy');
 const syncCopy=()=>{copy.disabled=!password.value;say('','crm-copy-status')};
 password?.addEventListener('input',syncCopy);
 copy?.addEventListener('click',async()=>{const ok=await copyTemporaryPassword(password,globalThis.navigator?.clipboard,doc);say(ok?'Contraseña copiada. Compártela de forma privada.':'Seleccionada. Mantén pulsado y elige Copiar.','crm-copy-status')});
 $('crm-generate')?.addEventListener('click',()=>{const bytes=crypto.getRandomValues(new Uint8Array(18));$('crm-password').value='Mc!'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');$('crm-password').type='text';syncCopy();});
 $('crm-create')?.addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget,d=new FormData(f),button=f.querySelector('[type=submit]');button.disabled=true;
  try{const ok=await call({action:'create',email:d.get('email'),password:d.get('password'),verified:d.get('verified')==='on'});if(ok)f.reset()}
  finally{$('crm-password').value='';$('crm-password').type='password';syncCopy();button.disabled=false}
 });
 $('crm-accounts')?.addEventListener('click',async e=>{const b=e.target.closest('[data-crm-id]');if(b&&confirm('¿Cambiar acceso a este CRM? Los contactos se conservan.'))await call({action:'set_active',userId:b.dataset.crmId,active:b.dataset.active==='true'})});
 return {load,count};
}
