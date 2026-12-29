import assert from 'node:assert/strict'
import {orderResults,RESULTS_PER_PAGE} from '../results-order.js'
import {tarjetaAnuncioHTML} from '../tarjeta-anuncio.js'
const ads = Array.from({length:15},(_,id)=>({id,titulo:'Auto <prueba>',precio:12,created_at:new Date(1600000000000+id*1000).toISOString()}))
Object.assign(ads[0],{plan_priority:4,featured_until:'2000-01-01'})
Object.assign(ads[1],{featured_plan:'destacado',plan_priority:3,featured_until:'2099-01-01'})
const ordered = orderResults(ads)
assert.equal(ordered[0].id,1)
assert.equal(ordered[1].id,14)
assert.equal(ordered.at(-1).id,0)
assert.equal(ordered.slice(RESULTS_PER_PAGE).length,3)
const html = ordered.slice(0,RESULTS_PER_PAGE).map(a=>tarjetaAnuncioHTML(a)).join('')
assert.equal((html.match(/data-ad-id=/g)||[]).length,12)
assert.ok(!html.includes('<prueba>'))
assert.deepEqual(orderResults([]),[])
console.log('OK resultados: prioridad, vigencia, fecha, paginación y escape')
