import assert from 'node:assert/strict'
import {renderHome} from '../home-render.js'
for (const n of [0,1,5,6,10,11,12,32,100]) {
  const ads = Array.from({length:n},(_,i)=>({id:i+1,titulo:'Prueba <texto>',precio:90,featured_plan:'destacado',featured_until:'2099-01-01',created_at:new Date(1700000000000-i*1000).toISOString(),categoria:'Autos',atributos_clave:{anio:2020}}))
  const html = renderHome(ads)
  const ids = [...html.matchAll(/data-ad-id="(\d+)"/g)].map(m=>Number(m[1]))
  assert.deepEqual(ids,ads.map(a=>a.id))
  assert.equal((html.match(/class="elite-banner-slide /g)||[]).length,Math.min(5,n))
  assert.equal((html.match(/class="elite-banner-slide active/g)||[]).length,n?1:0)
  assert.ok(!html.includes('<texto>'))
  console.log('OK',n)
}
