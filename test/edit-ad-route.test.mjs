import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
const branch = read('main.js').split("const {data, error} = await supabase.auth.getUser();")[1].split("} else if (path.endsWith('perfil.html'))")[0]
const openEditor = vm.runInNewContext('(async (supabase, window, document, loadModuleWhenNeeded) => {const {data,error}=await supabase.auth.getUser();'+branch+'})')

test('editar devuelve al login con el ID original si falta sesión',async()=>{
    const window = {location:{pathname:'/editar-anuncio.html',search:'?id=222'}}
    await openEditor({auth:{getUser:async()=>({data:{user:null}})}},window,{},()=>assert.fail('Se abrió el editor'))
    assert.equal(window.location.href,'login.html?redirect=%2Feditar-anuncio.html%3Fid%3D222')
})

test('editar pasa al editor el ID de cuenta verificado',async()=>{
    const calls = []
    await openEditor({auth:{getUser:async()=>({data:{user:{id:'cuenta'}}})}},{},{},async path=>{
        calls.push(path)
        return {initializeEditPage:id=>calls.push(id)}
    })
    assert.deepEqual(calls,['./editar-anuncio-logic.js','cuenta'])
})

test('leer y guardar el anuncio acota la operación al propietario',()=>{
    const source = read('editar-anuncio-logic.js')
    assert.match(source,/\.eq\('id', adId\)\s*\.eq\('user_id', ownerId\)/)
    assert.match(source,/\.update\(updateData\)\s*\.eq\('id', adIdNum\)\s*\.eq\('user_id', user.id\)/)
    assert.match(source,/if \(updateError \|\| !updatedAd\)/)
})
