import test from 'node:test';
import assert from 'node:assert/strict';
import { parseImmersive, preserveImmersive, sceneConfig, mediaUrl } from '../immersive-data.js';
import { publicGallery } from '../detail-public.js';
const url='https://example.com/room.jpg';
test('reads Android media from JSON exactly, rejects malformed and unsafe entries',()=>{
 const raw={'attr-recorrido_360':[{nombre:'Sala',url},{nombre:'<img>',url:'javascript:alert(1)'},{nombre:'Cocina',url:'https://example.com/k.jpg'}],fotos_360:[url,'https://example.com/b.jpg'],modelo_3d:'https://example.com/car.GLB?x=1'};
 const value=parseImmersive(JSON.stringify(raw));
 assert.equal(value.tour.length,2);assert.equal(value.tour[1].name,'Cocina');assert.equal(value.spin.length,2);assert.ok(value.model);
 assert.deepEqual(parseImmersive('bad JSON'),{tour:[],spin:[],model:null});
 assert.equal(mediaUrl('https://user:pass@evil.example/'),null);
 assert.equal(parseImmersive({modelo_3d:'https://example.com/a.html'}).model,null);
});
test('editing ordinary attributes preserves media without rewriting unknown metadata',()=>{
 const old={'attr-recorrido_360':[{nombre:'Sala',url}],fotos_360:[url],modelo_3d:'https://example.com/m.glb',color:'rojo'};
 assert.deepEqual(preserveImmersive(JSON.stringify(old),{color:'azul'}),{...old,color:'azul'});
});
test('full sphere supports ceiling and floor but legacy panorama does not stretch to poles',()=>{
 const scene=[{name:'Sala',url}];
 assert.equal(sceneConfig(scene,0,3072,1536).vaov,180);
 assert.equal(sceneConfig(scene,0,3000,1000).vaov,120);
});
test('ordinary gallery includes cover once, drops blanks independently of immersive media',()=>{
 assert.deepEqual(publicGallery({url_portada:url,url_galeria:[null,url,'a.jpg','', 'javascript:bad']},'https://example.com'),[url,'https://example.com/storage/v1/object/public/imagenes_anuncios/a.jpg']);
});
