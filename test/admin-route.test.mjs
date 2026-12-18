import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8')
const init = read('admin-logic.js').match(/document.addEventListener\('DOMContentLoaded', async \(\) => \{[^]*?\n\}\);/)[0]
async function visit(user, admin) {
  let start
  const calls = []
  const window = {location:{}}
  const content = {hidden:true,removeAttribute:name=>calls.push(name)}
  vm.runInNewContext('let currentAdminUser;\n'+init,{
    window,console,alert:()=>{},
    supabase:{auth:{getUser:async()=>({data:{user}})},rpc:async name=>{calls.push(name);return {data:admin}}},
    document:{addEventListener:(_,fn)=>{start=fn},getElementById:id=>id==='admin-content'?content:null},
    inicializarNavegacion:()=>calls.push('nav'),
    cargarDashboard:()=>calls.push('dashboard'),
    cargarTokens:()=>calls.push('tokens'),
    cargarUsuarios:()=>calls.push('users')
  })
  await start()
  return {calls,hidden:content.hidden,redirect:window.location.href}
}
test('Administración permanece cerrada para visitantes y usuarios comunes',async()=>{
  assert.deepEqual(await visit(null),{calls:[],hidden:true,redirect:'/index.html'})
  assert.deepEqual(await visit({id:'user'},false),{calls:['fn_es_admin'],hidden:true,redirect:'/index.html'})
})
test('el rol confirmado precede a la carga de datos administrativos',async()=>{
  assert.match(read('pages/admin.jsx'),/id="admin-content" hidden inert/)
  assert.deepEqual(await visit({id:'admin'},true),{calls:['fn_es_admin','nav','inert','dashboard','tokens','users'],hidden:false,redirect:undefined})
})
