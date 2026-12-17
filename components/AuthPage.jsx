import Head from 'next/head'
import {useState,useEffect} from 'react'

const screens = {
  login:['Iniciar Sesión','login-form','Entrar'],
  registro:['Crear una Cuenta','register-form','Registrarse'],
  'forgot-password':['Recuperar Contraseña','forgot-password-form','Enviar Enlace de Recuperación'],
  'reset-password':['Crear Nueva Contraseña','reset-password-form','Cambiar Contraseña']
}

function Password({id,label,current=false,disabled}) {
  const [visible,show] = useState(false)
  return <div className="password-container">
    <input id={id} name={id==='password-confirm'?'confirm-password':'password'}
      type={visible?'text':'password'} placeholder={label} aria-label={label}
      autoComplete={current?'current-password':'new-password'}
      required minLength={current?undefined:8} disabled={disabled}/>
    <button type="button" className="toggle-password" aria-controls={id} aria-pressed={visible}
      aria-label={(visible?'Ocultar ':'Mostrar ')+label.toLowerCase()} onClick={()=>show(!visible)}>
      <i className={visible?'fas fa-eye-slash':'fas fa-eye'} id={id+'-icon'} aria-hidden="true"/>
    </button>
  </div>
}

export default function AuthPage({mode}) {
  const [title,form,submit] = screens[mode]
  const login = mode==='login', register=mode==='registro', forgot=mode==='forgot-password', reset=mode==='reset-password'
  const [ready,setReady] = useState(false)
  useEffect(()=>{
    const enable = ()=>setReady(true)
    document.addEventListener('mc-auth-ready',enable)
    if (document.documentElement.dataset.authReady==='yes') enable()
    return ()=>document.removeEventListener('mc-auth-ready',enable)
  },[])
  return <>
    <Head>
      <title>{title+' | Mercados Central'}</title>
      <meta name="robots" content="noindex, nofollow, noarchive"/>
      <style>{"\n  .password-container {\n    position: relative;\n    width: 100%;\n  }\n  .password-container input {\n    width: 100%;\n    box-sizing: border-box;\n    padding-right: 50px;\n    margin: 0;\n  }\n  .password-container .toggle-password {\n    position: absolute;\n    right: 18px;\n    top: 50%;\n    transform: translateY(-50%);\n    background: none;\n    border: none;\n    cursor: pointer;\n    color: #666;\n    font-size: 1.1rem;\n    padding: 5px;\n    margin: 0;\n  }\n  .password-container .toggle-password:hover {\n    color: #00bfae;\n  }\n"}</style>
    </Head>
    <div id="navbar-container"/>
    <div className="login-center-container"><main className="auth-main"><div className="form-box">
      {forgot && <img className="auth-logo" src="logo-mercado-central.png" alt="Mercados Central"/>}
      <h2>{title}</h2>
      {forgot && <p>Ingresa tu correo electrónico para recibir un enlace de recuperación.</p>}
      {reset && <p>Ingresa tu nueva contraseña.</p>}
      <form id={form} method="post" onSubmit={event=>event.preventDefault()}>
        {register && <input id="nombre-negocio" name="nombre_negocio" type="text" autoComplete="organization"
          placeholder="Nombre de tu negocio" aria-label="Nombre de tu negocio" maxLength={100} disabled={!ready}/>}
        {!reset && <input id={login?'email':register?'email-register':'email-forgot'} type="email"
          name="email" placeholder="Correo electrónico" aria-label="Correo electrónico" autoComplete="email" required disabled={!ready}/>}
        {!forgot && <Password id={login?'password':register?'password-register':'password-reset'}
          current={login} label={reset?'Nueva contraseña':'Contraseña'} disabled={!ready}/>}
        {reset && <Password id="password-confirm" label="Confirmar contraseña" disabled={!ready}/>}
        {(register||reset) && <small>Mínimo 8 caracteres</small>}
        <button type="submit" disabled={!ready}>{submit}</button>
      </form>
      <noscript>Activa JavaScript para usar tu cuenta.</noscript>
      {login ? <>
        <div style={{textAlign:'center',margin:'20px 0'}}>o</div>
        <button type="button" id="google-login-btn" className="btn-google" disabled={!ready}>
          <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt=""/> Iniciar sesión con Google
        </button>
        <p>¿No tienes cuenta? <a href="registro.html">Regístrate</a></p>
        <p><a href="forgot-password.html">¿Olvidaste tu contraseña?</a></p>
      </> : <p>{register?'¿Ya tienes una cuenta? ':''}<a href="login.html">Iniciar sesión</a></p>}
    </div></main></div>
    <div id="footer-container"/>
  </>
}
