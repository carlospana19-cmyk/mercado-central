import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {paidPlan,canEditInteractive,newDraft,validateDraft,validateImage,validateModel,createUpload,sameSavedMedia,attachPublishedMedia} from '../immersive-editor.js';
const url='https://example.test/room.jpg';
const jpg=new File([Uint8Array.from([255,216,255,0,0,0,0,0,0,0,0,0])],'room.jpg',{type:'image/jpeg'});
function model(){const b=new Uint8Array(20);const v=new DataView(b.buffer);v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,b.length,true);return new File([b],'test.glb');}
test('Android plan parity including expiry and TOP alias',()=>{
    assert.ok(paidPlan('top'));assert.ok(paidPlan('premium'));assert.ok(!paidPlan('free'));
    assert.ok(!canEditInteractive({featured_plan:'free',selected_plan:'premium'}));
    assert.ok(!canEditInteractive({featured_plan:'premium',featured_until:'invalid'}));
    assert.ok(!canEditInteractive({featured_plan:'premium',featured_until:null}));
    assert.ok(!canEditInteractive({featured_plan:'premium',featured_until:'2020-01-01'},Date.parse('2021-01-01')));
    assert.ok(canEditInteractive({selected_plan:'basico',featured_until:'2031-01-01'},Date.parse('2030-01-01')));
});
test('validate dimensions, magic bytes, file size & GLB header',async()=>{
    await validateImage(jpg,true,async()=>[3000,1500]);
    await assert.rejects(validateImage(jpg,true,async()=>[1200,800]),/panorámica/);
    await assert.rejects(validateImage(new File([new Uint8Array(20)],'fake.jpg',{type:'image/jpeg'}),false,async()=>[10,10]),/contenido/);
    await assert.rejects(validateImage(new File([new Uint8Array(5*1024*1024+1)],'large.jpg'),false,async()=>[10,10]),/5 MB/);
    await validateModel(model());
    await assert.rejects(validateModel(new File([new Uint8Array(20)],'bad.glb')),/GLB/);
});
test('reject one-frame giro, too many scenes and empty labels',()=>{
    const d=newDraft();d.spin=[{url}];assert.throws(()=>validateDraft(d),/2 y 24/);
    d.spin=[];d.tour=Array.from({length:13},()=>({name:'Sala',url}));assert.throws(()=>validateDraft(d),/12 ambientes/);
    d.tour=[{name:' ',url}];assert.throws(()=>validateDraft(d),/nombre/);
});
function fake(failAt=Infinity,plan='premium'){
    const calls=[],removed=[],updates=[];
    const ad={featured_plan:plan,selected_plan:plan,featured_until:'2099-01-01',atributos_clave:{marca:'Honda'}};
    const client={storage:{from(bucket){
        assert.equal(bucket,'imagenes_anuncios');
        return {upload:async(path,file,opts)=>{calls.push({path,opts});return {error:calls.length===failAt?Error('falló'):null};},getPublicUrl:path=>({data:{publicUrl:'https://example.test/'+path}}),remove:async paths=>{removed.push(...paths);}};
    }},from(table){assert.equal(table,'anuncios');const q={select:()=>q,eq:()=>q,is:()=>q,gt:()=>q,single:async()=>({data:ad,error:null}),update:data=>{updates.push(data);return q;},maybeSingle:async()=>({data:{id:123},error:null})};return q;}};
    return {client,calls,removed,updates};
}
test('uploads only new files and keeps wire contract; removes intentionally deleted fields',async()=>{
    const f=fake(),d=newDraft({'attr-recorrido_360':[{nombre:'Sala',url}],fotos_360:[url,url],modelo_3d:'https://example.test/old.glb'});
    d.tour.push({name:'Cocina',file:jpg});d.spin=[];d.model={file:model()};
    const tx=createUpload(f.client,'user','stamp');
    const result=await tx.apply(d,{marca:'Honda',fotos_360:[url,url]});
    assert.equal(result.marca,'Honda');assert.equal(result['attr-recorrido_360'][0].url,url);
    assert.equal(result['attr-recorrido_360'][1].nombre,'Cocina');
    assert.equal(result.fotos_360,undefined);assert.ok(result.modelo_3d.endsWith('.glb'));
    assert.deepEqual(f.calls.map(x=>x.path),['user/immersive-stamp-pano-1.jpg','user/immersive-stamp-model.glb']);
    assert.equal(f.calls[1].opts.contentType,'model/gltf-binary');
    assert.equal(f.calls[0].opts.upsert,false);
});
test('rollback removes only newly uploaded assets on failure',async()=>{
    const f=fake(2),d=newDraft();d.tour=[{name:'Sala',url},{name:'Cocina',file:jpg},{name:'Baño',file:jpg}];
    const tx=createUpload(f.client,'user','stamp');
    await assert.rejects(tx.apply(d,{}),/falló/);await tx.rollback();
    assert.deepEqual(f.removed,['user/immersive-stamp-pano-1.jpg']);
});
test('publishing media checks server-derived plan before storage and updates existing ad',async()=>{
    const d=newDraft();d.tour=[{name:'Sala',file:jpg}];
    const free=fake(Infinity,'free');await assert.rejects(attachPublishedMedia(free.client,123,'user',d),/plan/);assert.equal(free.calls.length,0);
    const paid=fake();await attachPublishedMedia(paid.client,123,'user',d);
    assert.equal(paid.calls.length,1);assert.equal(paid.updates.length,1);
    assert.equal(JSON.parse(paid.updates[0].atributos_clave).marca,'Honda');
});
test('detect changed media from another device without treating normal attributes as conflict',()=>{
    assert.ok(sameSavedMedia({marca:'A',fotos_360:[url]},JSON.stringify({marca:'B',fotos_360:[url]})));
    assert.ok(!sameSavedMedia({fotos_360:[url]},{fotos_360:[]}));
});
