import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {authMode,authRoutes,localReturn} from '../auth-routes.js'
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('las cuatro rutas antiguas y Next conservan el mismo modo',()=>{
  for (const mode of authRoutes) {
    for(const suffix of ['','.html','/']) assert.equal(authMode('/'+mode+suffix),mode)
    assert.ok(read('next.config.mjs').includes("source:'/"+mode+".html'"))
  }
  for(const path of ['/perfil','/panel-unificado.html','/publicar.html','/privado/login']) assert.equal(authMode(path),null)
})
test('solo se vuelve al propio origen tras entrar',()=>{
  const base='https://www.mercadoscentral.com'
  assert.equal(localReturn('publicar.html?plan=1',base),base+'/publicar.html?plan=1')
  for(const v of ['//example.org','https://example.org','javascript:void(0)','']) assert.equal(localReturn(v,base),null)
})
test('cada formulario activa el controlador correcto antes de habilitarse',()=>{
  const src=read('auth-logic.js')
  const setup=src.match(/function setupForms\(\)[^]*?\n}/)[0]
  const google=src.match(/function setupGoogleButton\(\)[^]*?\n}/)[0]
  for(const [id,handler] of Object.entries({'login-form':'handleLogin','register-form':'handleRegister','forgot-password-form':'handleForgotPassword','reset-password-form':'handleResetPassword'})){
    const actions=[]
    const document={documentElement:{dataset:{}},getElementById:key=>key===id || (key==='google-login-btn'&&id==='login-form') ? {addEventListener:(type,fn)=>actions.push([type,fn])}:null,
      dispatchEvent:e=>actions.push(e.type)}
    vm.runInNewContext(setup+'\n'+google+'\nsetupForms()', {supabase:{},document,Event,[handler]:handler,signInWithGoogle:'google'})
    assert.deepEqual(actions[0],['submit',handler])
    if(id==='login-form') assert.deepEqual(actions[1],['click','google'])
    assert.equal(actions.at(-1),'mc-auth-ready')
  }
})
