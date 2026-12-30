import test from 'node:test';
import assert from 'node:assert/strict';
import {handler,validPassword} from '../supabase/functions/crm-account/handler.mjs';
import {copyTemporaryPassword} from '../admin-crm.js';
import {readFileSync} from 'node:fs';
import {crmAlerts,crmStats,crmPayload,setPasswordVisibility} from '../crm-model.js';
const id='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',password='Temporary!123';
const req=(body,token='admin')=>new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)});
function setup(){const calls=[];const privileged={createUser:async x=>{calls.push(['create',x.email]);return {id:other}},createProfile:async()=>calls.push('profile'),insertMembership:async x=>calls.push(['membership',x]),membership:async()=>({active:true,must_change_password:true}),verifyPassword:async()=>true,updatePassword:async uid=>calls.push(['rotate',uid]),finishRotation:async uid=>calls.push(['finish',uid]),deleteNewUser:async uid=>calls.push(['cleanup',uid]),existingUser:async()=>({id:other,email:'b@example.com',business:'B',isAdmin:false}),setActive:async()=>calls.push('toggle')};return {calls,privileged,run:handler({getCaller:async token=>token==='none'?null:{id,email:'admin@example.com',admin:token==='admin'},privileged})}}
test('unauthorized and ordinary seller cannot create users',async()=>{const {run,calls}=setup();assert.equal((await run(req({action:'create'},'none'))).status,401);assert.equal((await run(req({action:'create'},'seller'))).status,403);assert.deepEqual(calls,[])});
test('creates member only after verified email and strong password',async()=>{const {run,calls}=setup();const b={action:'create',email:'s@example.com',password,verified:true};assert.equal((await run(req({...b,verified:false}))).status,400);assert.equal((await run(req(b))).status,201);assert.equal(calls[2][1].must_change_password,true);assert.equal(calls[2][1].user_id,other);assert.equal(JSON.stringify(calls).includes(password),false)});
test('failed provisioning cleans up newly created account',async()=>{const s=setup();s.privileged.insertMembership=async()=>{throw Error('failure')};assert.equal((await s.run(req({action:'create',email:'a@example.com',password,verified:true}))).status,500);assert.deepEqual(s.calls.at(-1),['cleanup',other])});
test('rotate changes only signed-in account and reauthenticates',async()=>{const s=setup();s.privileged.verifyPassword=async()=>false;const b={action:'rotate',userId:other,currentPassword:password,password:'MyNewPassword!456'};assert.equal((await s.run(req(b,'seller'))).status,403);s.privileged.verifyPassword=async()=>true;assert.equal((await s.run(req(b,'seller'))).status,200);assert.deepEqual(s.calls,[['rotate',id],['finish',id]])});
test('existing public users cannot be enrolled even via the previous endpoint',async()=>{const {calls,run}=setup();assert.equal((await run(req({action:'enable',userId:other}))).status,400);assert.deepEqual(calls,[])});
test('reminders track overdue followups and upcoming expiry, exclude lost',()=>{const rows=[{id:1,name:'A',stage:'negotiating',followup_date:'2026-12-29',expiration_date:'2027-01-03'},{id:2,name:'B',stage:'won',followup_date:'2026-12-30',expiration_date:'2027-01-02'},{id:3,name:'C',stage:'lost',expiration_date:'2027-01-01'}];const a=crmAlerts(rows,'2026-12-30');assert.deepEqual(a.map(x=>x.date),['2026-12-29','2027-01-02','2027-01-03']);assert.deepEqual(crmStats(rows,a),{total:3,negotiating:1,alerts:3,won:1})});
test('payload ignores ownership and password, allows empty dates',()=>{const d=new FormData();d.set('name','A');d.set('owner_id',other);d.set('password',password);assert.equal(crmPayload(d).owner_id,undefined);assert.equal(crmPayload(d).followup_date,null);assert.equal(validPassword('short'),false)});

test('copy button copies the exact password, reports denial honestly',async()=>{let copied;const input={value:password,type:'password',focus(){},select(){this.selected=true}};assert.equal(await copyTemporaryPassword(input,{writeText:async v=>{copied=v}},{}),true);assert.equal(copied,password);assert.equal(await copyTemporaryPassword(input,{writeText:async()=>{throw Error('denied')}},{execCommand:()=>false}),false);assert.equal(input.selected,true);assert.equal(await copyTemporaryPassword(input,null,{execCommand:()=>true}),true)});
test('CRM form has only manual account fields and copy button, no public user selector',()=>{const html=readFileSync(new URL('../admin.html',import.meta.url),'utf8');assert.match(html,/id="crm-copy"/);assert.doesNotMatch(html,/id="crm-existing"|id="crm-enable"|id="crm-business"|id="crm-name"/)});

test('password eye toggles each field without changing its value and localizes labels',()=>{const input={type:'password',value:'Secret!12345'},attrs={},button={setAttribute(k,v){attrs[k]=v}};setPasswordVisibility(input,button,true);assert.equal(input.type,'text');assert.equal(input.value,'Secret!12345');assert.equal(attrs['aria-pressed'],'true');assert.equal(attrs['aria-label'],'Ocultar contraseña');setPasswordVisibility(input,button,false,true);assert.equal(input.type,'password');assert.equal(attrs['aria-label'],'Show password');assert.equal(attrs['aria-pressed'],'false')});
test('all rotation fields are initially masked and eyes cannot submit the form',()=>{const html=readFileSync(new URL('../mi-negocio.html',import.meta.url),'utf8');assert.equal((html.match(/type="button" class="password-toggle"/g)||[]).length,3);assert.equal((html.match(/id="rotate-[^"]+" type="password"/g)||[]).length,3);assert.match(html,/type="submit" data-en="Change password"/)});

test('company portfolio endpoints require admin; source/target and contact validated',async()=>{
 const s=setup();s.privileged.listContacts=async (source,page)=>({contacts:[],count:0});s.privileged.transfer=async(actor,source,target,contact)=>{s.calls.push([actor,source,target,contact]);return 2};
 assert.equal((await s.run(req({action:'list_contacts',source:null,page:0},'seller'))).status,403);
 assert.equal((await s.run(req({action:'transfer',source:null,target:other,contact:null},'seller'))).status,403);
 assert.equal((await s.run(req({action:'transfer',source:other,target:other,contact:null}))).status,400);
 assert.equal((await s.run(req({action:'transfer',source:null,target:other,contact:'fake'}))).status,400);
 const list=await s.run(req({action:'list_contacts',source:null,page:0}));assert.equal((await list.json()).count,0);
 const result=await s.run(req({action:'transfer',source:null,target:other,contact:null}));assert.equal((await result.json()).count,2);
 assert.deepEqual(s.calls,[[id,null,other,null]]);
});
test('archived company cards retain notes and dates, escape HTML',async()=>{
 const {portfolioCard}=await import('../admin-crm-portfolio.js');
 const html=portfolioCard({id:other,name:'<script>',notes:'<img onerror=bad>',followup_date:'2027-01-05',archived_at:'2026-12-30'},true);
 assert.match(html,/Archivado/);assert.match(html,/2027-01-05/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<img onerror/);assert.match(html,/data-transfer-contact/);assert.match(html,/data-restore-contact/);
});
