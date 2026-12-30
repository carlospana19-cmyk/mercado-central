import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {preserveExistingMedia} from '../ad-existing-media.js';
const read = name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('public release does not load any experimental immersive controls',()=>{
 for(const p of ['publicar.html','editar-anuncio.html','form-logic.js','editar-anuncio-logic.js','product-detail-logic.js']) assert.doesNotMatch(read(p),/immersive-editor|immersive-viewer|initImmersive|mountImmersiveEditor/);
 for(const p of ['immersive-editor.js','immersive-viewer.js','immersive-data.js']) assert.equal(existsSync(new URL('../'+p,import.meta.url)),false);
});
test('ordinary edits retain existing Android media without presenting it',()=>{
 const raw={'attr-recorrido_360':[{nombre:'Sala',url:'https://example.com/sala.jpg'}],fotos_360:['a','b'],modelo_3d:'m.glb',color:'rojo'};
 assert.deepEqual(preserveExistingMedia(JSON.stringify(raw),{color:'azul'}),{...raw,color:'azul'});
});
