import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../panel-unificado-logic.js',import.meta.url),'utf8')
const init = source.match(/document.addEventListener\('DOMContentLoaded', async \(\) => \{[^]*?\n\}\);/)[0]

async function startPanel(user) {
    let ready
    const calls = []
    const window = {location:{href:'/panel-unificado.html'}}
    const context = {
        window,
        supabase:{auth:{getUser:async()=>({data:{user}})}},
        document:{
            addEventListener:(_,handler)=>{ready=handler},
            querySelector:()=>({removeAttribute:attr=>calls.push(attr)}),
            getElementById:()=>({remove:()=>calls.push('loading')})
        },
        loadLocationOptions:async()=>calls.push('locations'),
        loadUserProfile:async()=>calls.push('profile'),
        loadUserAds:async()=>calls.push('ads'),
        initializeEventListeners:()=>calls.push('listeners'),
        initMessagesSection:async user=>calls.push('messages:'+user.id)
    }
    vm.runInNewContext('let currentUserId;\n'+init,context)
    await ready()
    return {url: window.location.href,calls}
}

test('panel desvía al visitante antes de consultar el perfil',async()=>{
    assert.deepEqual(await startPanel(null),{url:'login.html',calls:[]})
})
test('panel activa el formulario una vez que termina la inicialización de cuenta',async()=>{
    const result = await startPanel({id:'test-user'})
    assert.deepEqual(result.calls,['locations','profile','ads','listeners','inert','loading','messages:test-user'])
})
