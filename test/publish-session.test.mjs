import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
const source = readFileSync(new URL('../publish-logic.js', import.meta.url),'utf8')
test('la publicación bloquea el formulario de visitantes y lo habilita tras la sesión', () => {
  const checks = []
  const button = {style:{}}
  const form = {
    setAttribute: name=>checks.push(['set',name]),
    removeAttribute: name=>checks.push(['remove',name]),
    querySelector: ()=>button
  }
  const functions = source.match(/function (?:disableFormForGuests|enableFormForUsers)\(\)[^]*?\n}/g)
  const context = vm.createContext({document:{getElementById:()=>form}})
  vm.runInContext(functions.join('\n')+'\ndisableFormForGuests()',context)
  assert.equal(button.disabled,true)
  vm.runInContext('enableFormForUsers()',context)
  assert.equal(button.disabled,false)
  assert.deepEqual(checks,[['set','inert'],['remove','inert']])
})
