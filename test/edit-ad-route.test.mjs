import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {openEditor} from '../edit-route.js'

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
const fixture = auth => {
    const location = {pathname:'/editar-anuncio.html',search:'?id=222'}
    const status = {}
    const calls = []
    return {location,status,calls,run:()=>openEditor({auth,location,
        document:{getElementById:()=>status},
        loadEditor:async()=>({initializeEditPage:id=>calls.push(id)})
    })}
}
const session = async()=>({data:{session:{}}})
const redirect = 'login.html?redirect=%2Feditar-anuncio.html%3Fid%3D222'

test('visitante conserva el ID sin hacer una consulta autenticada',async()=>{
    const f=fixture({getSession:async()=>({data:{session:null}}),getUser:()=>assert.fail('getUser')})
    await f.run()
    assert.equal(f.location.href,redirect)
    assert.deepEqual(f.calls,[])
})
test('una sesión rechazada devuelve al login',async()=>{
    const f=fixture({getSession:session,getUser:async()=>({error:{status:401}})})
    await f.run()
    assert.equal(f.location.href,redirect)
    assert.deepEqual(f.calls,[])
})
test('una falla transitoria conserva la página y el editor cerrado',async()=>{
    const f=fixture({getSession:session,getUser:async()=>({error:{status:503}})})
    await f.run()
    assert.equal(f.location.href,undefined)
    assert.match(f.status.textContent,/Recarga/)
    assert.deepEqual(f.calls,[])
})
test('el editor recibe el ID verificado por Supabase',async()=>{
    const f=fixture({getSession:session,getUser:async()=>({data:{user:{id:'cuenta'}}})})
    await f.run()
    assert.deepEqual(f.calls,['cuenta'])
})

test('leer y guardar el anuncio acota la operación al propietario',()=>{
    const source = read('editar-anuncio-logic.js')
    assert.match(source,/\.eq\('id', adId\)\s*\.eq\('user_id', ownerId\)/)
    assert.match(source,/\.update\(updateData\)\s*\.eq\('id', adIdNum\)\s*\.eq\('user_id', user.id\)/)
    assert.match(source,/if \(updateError \|\| !updatedAd\)/)
})
