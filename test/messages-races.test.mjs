import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const source = readFileSync(new URL('../messages-logic.js',import.meta.url),'utf8')
const formCode = source.match(/function bindChatForm\(\)[^]*?\n}/)[0]

function fixture() {
  let handler, resolve, reject
  const sent = [], rendered = []
  const input = {value:'Hola'}
  const button = {disabled:false}
  const form = {dataset:{},querySelector:()=>button,addEventListener:(_,fn)=>{handler=fn}}
  const context = vm.createContext({
    currentConvId:'A',
    document:{getElementById:id=>id==='chat-form'?form:input},
    sendMessage:(id,text)=>{
      sent.push([id,text])
      return new Promise((ok,fail)=>{resolve=ok;reject=fail})
    },
    appendMessage:msg=>rendered.push(msg),
    loadConversations(){}, alert(){}, console:{error(){}}
  })
  vm.runInContext(formCode+'\nbindChatForm()',context)
  return {sent,rendered,input,button,context,submit:()=>handler({preventDefault(){}}),
    succeed:()=>resolve({id:1}),fail:()=>reject(new Error('sin conexión'))}
}

test('un envío pendiente no se duplica ni aparece en el chat siguiente',async()=>{
  const f=fixture()
  const pending=f.submit()
  assert.equal(f.button.disabled,true)
  f.input.value='Segundo mensaje'
  await f.submit()
  assert.deepEqual(f.sent,[['A','Hola']])
  f.context.currentConvId='B'
  f.succeed()
  await pending
  assert.deepEqual(f.rendered,[])
  assert.equal(f.button.disabled,false)
})

test('un envío fallido recupera el borrador y permite reintentar',async()=>{
  const f=fixture()
  const pending=f.submit()
  f.fail()
  await pending
  assert.equal(f.input.value,'Hola')
  assert.equal(f.button.disabled,false)
})
