import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import * as seller from '../seller-public.js'
import {esc,rebajaHTML} from '../utilidades-ui.js'

const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8')
const guard = read('auth-logic.js').match(/export async function checkUserLoggedIn[^]*?\n}/)[0].replace('export ','')
const id = '12345678-1234-4123-8123-123456789abc'
async function visit(path) {
    const location = new URL(path,'https://example.org/')
    const window = {location:{pathname:location.pathname,href:location.href}}
    const supabase = {auth:{getSession:async()=>({data:{session:null}})}}
    await vm.runInNewContext(guard+'\ncheckUserLoggedIn()', {window,supabase})
    return window.location.href
}

test('visitante sigue el enlace del detalle al perfil público',async()=>{
    const render = read('pages/detalle-producto.jsx').match(/function initialHTML[^]*?\n}/)[0]
    const ad = {user_id:id,profiles:{nombre_negocio:'Tienda'}}
    const html = vm.runInNewContext(render+'\ninitialHTML(ad,[])',{
        shell:read('detalle-producto.html'),ad,esc,rebajaHTML,galleryMarkup:()=>''})
    const href = html.match(/class="seller-link" href="([^"]+)"/)[1]
    assert.equal(href,'perfil-vendedor.html?id='+id)
    assert.equal(await visit('detalle-producto.html?id=222'),'https://example.org/detalle-producto.html?id=222')
    assert.equal(await visit(href),'https://example.org/'+href)
    for (const path of ['perfil-vendedor','perfil-vendedor/','PERFIL-VENDEDOR.html/'])
        assert.equal(await visit(path),'https://example.org/'+path)
})

test('detalle muestra descuento del precio anterior verificado fuera del precio dinámico',()=>{
    const render = read('pages/detalle-producto.jsx').match(/function initialHTML[^]*?\n}/)[0]
    const ctx = {shell:read('detalle-producto.html'),esc,rebajaHTML,galleryMarkup:()=>''}
    const show = ad => vm.runInNewContext(render+'\ninitialHTML(ad,[])',{...ctx,ad})
    const html = show({precio:15000,precio_original:20000})
    assert.match(html,/id="product-price">[^<]*<\/div><div class="detail-price-drop">/)
    assert.match(html,/−25%/)
    assert.doesNotMatch(show({precio:15000,precio_original:null}),/detail-price-drop/)
    assert.doesNotMatch(show({precio:21000,precio_original:20000}),/detail-price-drop/)
})

test('el visitante no accede a rutas privadas',async()=>{
    for (const path of ['perfil.html','perfil','publicar.html','editar.html','panel.html','dashboard.html','perfil-vendedor-privado','privado/perfil-vendedor'])
        assert.equal(await visit(path),'login.html')
})

test('Cargar más completa 53 anuncios desde 24 iniciales sin repetir tarjetas',async()=>{
    const rows = Array.from({length:53},(_,i)=>({id:i+1}))
    const ids = rows.slice(0,24).map(x=>x.id)
    const ranges = []
    const grid = {
        hasAttribute:()=>true, addEventListener(){},
        querySelectorAll:()=>ids.map(n=>({dataset:{adId:String(n)}})),
        insertAdjacentHTML:(_,html)=>ids.push(...html.trim().split(' ').map(Number))
    }
    let click
    const button = {style:{},addEventListener:(_,fn)=>{click=fn}}
    const fields = {'perfil-anuncios':grid,'perfil-cargar-mas':button}
    const query = {select(){return this},eq(){return this},order(){return this},
        maybeSingle:async()=>({data:null}),
        range:async(a,b)=>{ranges.push([a,b]);return {data:rows.slice(a,b+1),count:rows.length}}}
    const source = read('perfil-vendedor-logic.js').replace(/^import .*$/gm,'')
    vm.runInNewContext(source,{...seller,URLSearchParams,window:{location:{search:'?id='+id}},
        document:{getElementById:key=>fields[key]||{style:{}}},supabase:{from:()=>query},
        COLUMNAS_TARJETA:'id',tarjetaAnuncioHTML:row=>row.id+' ',initializeAllCardLikes(){}})
    await click()
    assert.equal(ids.length,48)
    assert.equal(button.style.display,'block')
    await click()
    assert.deepEqual(ranges,[[24,47],[48,71]])
    assert.deepEqual(ids,rows.map(row=>row.id))
    assert.equal(button.style.display,'none')
})

test('Sentry se inicia una vez sin enviar eventos',()=>{
    const calls = []
    const window = {Sentry:{init:config=>calls.push(config)}}
    const script = read('sentry-client.js')
    vm.runInNewContext(script,{window})
    vm.runInNewContext(script,{window})
    assert.equal(calls.length,1)
    assert.equal(calls[0].replaysSessionSampleRate,0)
    assert.equal(calls[0].replaysOnErrorSampleRate,0)
    assert.equal((read('pages/_document.jsx').match(/sentry-client\.js/g)||[]).length,1)
})
