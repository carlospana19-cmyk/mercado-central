import {supabase} from './supabase-client.js';
import {esc} from './utilidades-ui.js';
import {crmAlerts,crmStats,crmPayload,setPasswordVisibility} from './crm-model.js';
const $=id=>document.getElementById(id);
const labels={new:['Nuevo','New'],contacted:['Contactado','Contacted'],negotiating:['En negociación','Negotiating'],won:['Venta cerrada','Won'],lost:['No concretada','Lost']};
let en=localStorage.getItem('mc_lang')==='en',user,rows=[],ready=false,busy=false;
const tr=(es,eng)=>en?eng:es;
const say=(es,eng)=>{$('status').textContent=tr(es,eng)};
const original=new Map(Array.from(document.querySelectorAll('[data-en]')).map(e=>[e,e.textContent]));
const passwordToggles=Array.from(document.querySelectorAll('[data-password-for]'));
function syncPasswordToggles(mask=false){for(const button of passwordToggles){const input=$(button.dataset.passwordFor);setPasswordVisibility(input,button,!mask&&input.type==='text',en)}}
for(const button of passwordToggles)button.addEventListener('click',()=>{const input=$(button.dataset.passwordFor);setPasswordVisibility(input,button,input.type==='password',en)});
function applyLanguage(){document.documentElement.lang=en?'en':'es';$('lang').textContent=en?'ES':'EN';for(const [e,es] of original)e.textContent=en?e.dataset.en:es;syncPasswordToggles();if(ready)render()}
$('lang').onclick=()=>{en=!en;localStorage.setItem('mc_lang',en?'en':'es');applyLanguage()};
$('logout').onclick=async()=>{await supabase.auth.signOut();location.replace('/login.html')};
applyLanguage();
async function access(){
 try{
  const {data,error}=await supabase.auth.getUser();if(error||!data.user){location.replace('/login.html?redirect=/mi-negocio.html');return}
  user=data.user;
  const r=await supabase.from('crm_memberships').select('active,must_change_password').eq('user_id',user.id).maybeSingle();
  if(r.error){say('No se pudo comprobar el acceso. Recarga para reintentar.','Could not verify access. Reload to retry.');return}
  if(!r.data?.active){say('Tu cuenta no tiene CRM habilitado. Contacta con administración.','Your CRM is not enabled. Contact administration.');return}
  if(r.data.must_change_password){$('rotation').hidden=false;say('Antes de entrar, establece una contraseña personal.','Set your personal password before entering.');return}
  $('business').textContent=user.email||'';$('workspace').hidden=false;ready=true;await load();
 }catch{say('No se pudo comprobar el acceso.','Could not verify access.')}
}
$('rotate').onsubmit=async e=>{
 e.preventDefault();const f=e.currentTarget,d=new FormData(f),b=f.querySelector('[type=submit]');if(d.get('password')!==d.get('confirm')){say('Las contraseñas no coinciden.','Passwords do not match.');return}
 b.disabled=true;
 try{const {error}=await supabase.functions.invoke('crm-account',{body:{action:'rotate',password:d.get('password'),currentPassword:d.get('currentPassword')}});if(error)throw error;f.reset();await supabase.auth.signOut();location.replace('/login.html?redirect=/mi-negocio.html')}
 catch{say('No se pudo cambiar la contraseña. Revisa la contraseña actual y reintenta.','Could not change password. Check current password and retry.')}finally{f.reset();syncPasswordToggles(true);b.disabled=false}
};
async function load(){
 const all=[];for(let start=0;;start+=500){const r=await supabase.from('crm_contacts').select('*').eq('owner_id',user.id).is('archived_at',null).order('created_at',{ascending:false}).order('id').range(start,start+499);if(r.error){say('No se pudieron cargar los clientes.','Could not load clients.');return}all.push(...r.data);if(r.data.length<500)break}
 rows=all;render();say('','');
}
const stage=x=>labels[x]?.[en?1:0]||'';
function render(){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Panama',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));const today=parts.year+'-'+parts.month+'-'+parts.day;
 const alerts=crmAlerts(rows,today),stats=crmStats(rows,alerts);
 for(const [k,v] of Object.entries(stats))$(k).textContent=v;
 $('reminders').innerHTML=alerts.map(a=>`<div class="alert ${a.date<today?'overdue':''}"><b>${esc(a.name)}</b> · ${a.kind==='followup'?tr('Seguimiento','Follow-up'):tr('Vencimiento','Expiry')} · ${esc(a.date)} ${a.date<today?tr('(vencido)','(overdue)'):''}</div>`).join('')||tr('No hay recordatorios próximos.','No upcoming reminders.');
 const q=$('search').value.toLowerCase(),filter=$('filter').value;
 $('clients').innerHTML=rows.filter(r=>(!filter||r.stage===filter)&&[r.name,r.phone,r.email,r.interest].join(' ').toLowerCase().includes(q)).map(r=>{
 const digits=r.phone.replace(/\D/g,'');const wa=/^[1-9]\d{7,14}$/.test(digits)?`<a target="_blank" rel="noopener noreferrer" href="https://wa.me/${digits}">WhatsApp</a>`:'';
 return `<article class="client"><h3>${esc(r.name)} <span class="tag">${esc(stage(r.stage))}</span></h3><p>${esc(r.interest||'')}</p><p>${esc(r.phone||'')} ${esc(r.email||'')}</p><p>${r.budget!==null?'$'+esc(r.budget):''}</p><div class="heading"><button type="button" data-edit="${esc(r.id)}">${tr('Editar','Edit')}</button><button type="button" class="secondary" data-archive="${esc(r.id)}">${tr('Archivar','Archive')}</button>${wa}</div></article>`}).join('')||tr('No hay clientes.','No clients.');
}
function openEditor(row){const f=$('client-form');f.reset();if(row)for(const e of f.elements){if(e.name&&row[e.name]!=null)e.value=row[e.name]}$('editor').hidden=false;$('editor').scrollIntoView({behavior:'smooth'});f.elements.namedItem('name').focus()}
$('add').onclick=()=>{if(ready)openEditor(null)};
$('cancel').onclick=()=>{$('editor').hidden=true};
$('search').oninput=render;$('filter').onchange=render;
$('clients').onclick=async e=>{if(!ready||busy)return;const a=e.target.closest('[data-edit],[data-archive]');if(!a)return;if(a.dataset.edit)openEditor(rows.find(x=>x.id===a.dataset.edit));else if(confirm(tr('¿Archivar este cliente? La empresa conserva la ficha.','Archive this client? The company keeps the record.'))){busy=true;try{const r=await supabase.from('crm_contacts').update({archived_at:new Date().toISOString()}).eq('id',a.dataset.archive).eq('owner_id',user.id).select('id').single();if(r.error)throw r.error;await load()}catch{say('No se pudo archivar.','Could not archive.')}finally{busy=false}}};
$('client-form').onsubmit=async e=>{e.preventDefault();if(!ready||busy)return;const f=e.currentTarget,d=new FormData(f),b=f.querySelector('button');busy=true;b.disabled=true;
 try{const p=crmPayload(d);const result=d.get('id')?await supabase.from('crm_contacts').update(p).eq('id',d.get('id')).eq('owner_id',user.id).select('id').single():await supabase.from('crm_contacts').insert({...p,owner_id:user.id}).select('id').single();if(result.error)throw result.error;$('editor').hidden=true;await load();say('Cliente guardado.','Client saved.')}
 catch{say('No se pudo guardar. Verifica los datos.','Could not save. Check the details.')}finally{busy=false;b.disabled=false}};
access();
