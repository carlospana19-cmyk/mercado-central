import test from 'node:test';
import assert from 'node:assert/strict';
import {pesoPlan, rebajaPrecio, rebajaHTML, planVigente} from '../utilidades-ui.js';
import {renderHome} from '../home-render.js';
import {orderResults} from '../results-order.js';
import {tarjetaAnuncioHTML} from '../tarjeta-anuncio.js';
const future='2099-01-01', past='2000-01-01';
const ad=(id,plan='destacado',other={})=>({id,titulo:'Fixture '+id,precio:800,activo:true,featured_plan:plan,featured_until:future,created_at:new Date(1700000000000+id*1000).toISOString(),categoria:'Autos',...other});
test('plan effective: priority is coherent despite stale numeric values',()=>{
 const rows=[ad(1,'premium',{plan_priority:99}),ad(2,'destacado',{plan_priority:1}),ad(3,'top'),ad(4,'basico'),ad(5,'destacado',{featured_until:past}),ad(6,'free'),ad(7,'premium',{featured_until:null})];
 assert.deepEqual(orderResults(rows).map(a=>a.id),[3,2,1,4,7,6,5]);
 assert.equal(planVigente(ad(9,'premium',{featured_until:null})), 'free');
 assert.equal(pesoPlan(ad(9,'premium',{featured_until:'x'})),0);
});
test('cascade 5 + 6 + categories, no duplicate/sold/expired/free placement',()=>{
 const rows=Array.from({length:17},(_,i)=>ad(i+1));
 const html=renderHome([...rows,ad(20,'free'),ad(21,'premium'),ad(22,'destacado',{is_sold:true}),ad(23,'destacado',{featured_until:past}),rows[0]]);
 const ids=[...html.matchAll(/data-ad-id="(\d+)"/g)].map(m=>Number(m[1]));
 assert.deepEqual(ids,rows.map(a=>a.id).reverse());
 assert.equal((html.match(/class="elite-banner-slide /g)||[]).length,5);
 assert.equal((html.match(/class="ads-row row-3-cols">/g)||[]).length,1);
 const fallback=renderHome([ad(1,'free'),ad(2,'premium')]);
 assert.ok(fallback.includes('Anuncios recientes'));
 assert.ok(!fallback.includes('elite-banner-slide'));
 assert.ok(!renderHome([ad(1,'destacado',{is_sold:true})]).includes('data-ad-id'));
});
test('discount is calculated only from valid lower price; rollout gated',()=>{
 const x=ad(1,'free',{precio_original:1000});
 assert.deepEqual(rebajaPrecio(x),{anterior:'B/. 1,000',porcentaje:20});
 assert.equal(rebajaPrecio({...x,precio:1100}),null);
 assert.equal(rebajaPrecio({...x,precio:0}),null);
 assert.equal(rebajaPrecio({...x,precio:999}),null);
 assert.equal(rebajaPrecio({...x,precio_original:'NaN'}),null);
 assert.equal(rebajaPrecio({...x,is_sold:true}),null);
 assert.equal(rebajaHTML(x),'');
 assert.match(tarjetaAnuncioHTML(x,{rebajasVerificadas:true}),/−20%/);
 assert.match(renderHome([ad(2,'destacado',{precio_original:1000})],{rebajasVerificadas:true}),/−20%/);
});
