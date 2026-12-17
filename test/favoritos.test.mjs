import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
const source = readFileSync(new URL('../favoritos-logic.js',import.meta.url),'utf8').replace(/^import .*$/gm,'').replace('void start()','start()')
function fixture(user) {
  const calls = []
  const request = {}
  for (const name of ['select','eq','order','limit','lt']) request[name]=(...args)=>{calls.push([name,...args]);return request}
  request.then = resolve => resolve({data:Array.from({length:25},(_,i)=>({anuncio_id:30-i,anuncios:{id:30-i}}))})
  const grid = {children:[],addEventListener(){},querySelectorAll:()=>[],insertAdjacentHTML(_,html){this.children.push(...html.trim().split(' '))}}
  const more = {addEventListener(_,fn){this.click=fn}}
  const status = {}
  const elements = {'results-container':grid,'favorites-status':status,'favorites-more':more}
  const done = vm.runInNewContext(source,{
    supabase:{auth:{getUser:async()=>({data:{user}})},from:name=>{calls.push(['from',name]);return request}},
    document:{getElementById:key=>elements[key]},
    window:{location:{replace:path=>calls.push(['redirect',path])}},
    COLUMNAS_TARJETA:'id',tarjetaAnuncioHTML:ad=>ad.id+' '
  })
  return {done,calls,grid,more}
}
test('sin sesión vuelve al login sin consultar la lista',async()=>{
  const f=fixture(null)
  await f.done
  assert.deepEqual(f.calls,[['redirect','/login.html?redirect=%2Ffavoritos.html']])
})
test('favoritos consulta solo la cuenta activa y avanza desde el último anuncio',async()=>{
  const f=fixture({id:'usuario-de-prueba'})
  await f.done
  assert.ok(f.calls.some(c=>c[0]==='eq'&&c[1]==='user_id'&&c[2]==='usuario-de-prueba'))
  assert.equal(f.grid.children.length,24)
  assert.equal(f.more.hidden,false)
  await f.more.click()
  assert.ok(f.calls.some(c=>c[0]==='lt'&&c[1]==='anuncio_id'&&c[2]===7))
})
