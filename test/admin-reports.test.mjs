import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminModeration,reportCardHTML} from '../admin-reports.js';
import {readFileSync} from 'node:fs';

const fixture={id:5,anuncio_id:123,estado:'pendiente',motivo:'fraude',
  detalle:'<img src=x onerror=alert(1)>',anuncio:{titulo:'<script>bad</script>',user_id:'12345678-1234-4123-8123-123456789abc'},
  reporter_id:'12345678-1234-4123-8123-123456789abc',created_at:'2026-12-30T12:00:00Z'};
test('report card escapes user content and has only allowed status actions',()=>{
  const html=reportCardHTML(fixture);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/&lt;img/);
  assert.doesNotMatch(html,/<script>|<img/);
  assert.match(html,/detalle-producto\.html\?id=123/);
  assert.match(html,/data-report-state="revisado"/);
  assert.match(html,/data-report-state="descartado"/);
  assert.doesNotMatch(reportCardHTML({...fixture,estado:'revisado'}),/data-report-state/);
  assert.doesNotMatch(reportCardHTML({...fixture,id:'5" onclick="bad',anuncio_id:'javascript:bad'}),/data-report-id|javascript:bad/);
});
test('moderation visible only inside protected admin, pending count present',()=>{
  const r=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  assert.match(r('pages/admin.jsx'),/id="admin-content" hidden inert/);
  assert.match(r('admin.html'),/id="stat-reportes"/);
  assert.match(r('admin.html'),/id="section-reportes"/);
  assert.match(r('admin-logic.js'),/if \(sectionId === 'reportes'\)/);
});
function mock(auth=true,confirm=true) {
  const fields=Object.fromEntries(['report-list','report-status','report-filter','report-prev','report-next','report-page','stat-reportes'].map(id=>[id,{value:'pendiente',addEventListener(){}}]));
  const calls=[];
  let updated=false;
  const make=()=> {
    let mode;
    const q={select(p,opts){calls.push(['select',p,opts]);if(!mode)mode=opts?.head?'count':'list';return q;},
      eq(k,v){calls.push(['eq',k,v]);return q;},order(){return q;},range(){return q;},
      update(value){calls.push(['update',value]);mode='update';return q;},
      maybeSingle(){updated=true;return Promise.resolve({data:{id:5},error:null});},
      then(resolve){resolve(mode==='count'?{count:updated?0:1,error:null}:{data:updated?[]:[fixture],count:updated?0:1,error:null});}};
    return q;
  };
  const mod=createAdminModeration({supabase:{from(name){calls.push(['from',name]);return make();}},doc:{getElementById:id=>fields[id]},isAuthorized:()=>auth,confirmAction:()=>confirm});
  return {fields,calls,mod};
}
test('unverified user never queries reports nor updates status',async()=>{
  const {calls,mod}=mock(false);
  await mod.load(); await mod.refreshCount(); assert.equal(await mod.resolve('5','revisado'),false);
  assert.deepEqual(calls,[]);
});
test('pending reports counted, confirmed status-only update and refresh',async()=>{
  const {fields,calls,mod}=mock();
  await mod.load(); await mod.refreshCount();
  assert.equal(fields['stat-reportes'].textContent,'1');
  assert.match(fields['report-list'].innerHTML,/Reporte #5/);
  assert.equal(await mod.resolve('5','revisado'),true);
  assert.deepEqual(calls.filter(c=>c[0]==='update'),[['update',{estado:'revisado'}]]);
  assert.ok(calls.some(c=>c[0]==='eq'&&c[1]==='estado'&&c[2]==='pendiente'));
  assert.equal(fields['stat-reportes'].textContent,'0');
});
test('cancelled and invalid actions do not modify the database',async()=>{
  const {calls,mod}=mock(true,false);
  assert.equal(await mod.resolve('5','descartado'),false);
  assert.equal(await mod.resolve('5','suspendido'),false);
  assert.deepEqual(calls,[]);
});
