import fs from 'node:fs'
  const config = fs.readFileSync(process.cwd()+'/supabase-client.js','utf8')
  const key = config.match(/const supabaseAnonKey\s*=\s*['"](sb_publishable_[\w-]+)['"]/)?.[1]
  const origin = config.match(/const supabaseUrl\s*=\s*['"](https:\/\/[a-z0-9]+\.supabase\.co)/)?.[1]
if (!key || !origin) throw Error("Falta configuración pública de Supabase")
export default {
  env: { MC_PUBLIC_KEY: key, MC_PUBLIC_URL: origin },
  poweredByHeader: false,
  async rewrites() { return {beforeFiles:[{source:'/admin.html',destination:'/admin'},{source:'/publicar.html',destination:'/publicar'},{source:'/editar-anuncio.html',destination:'/editar-anuncio'},{source:'/panel-unificado.html',destination:'/panel-unificado'},{source:'/favoritos.html',destination:'/favoritos'},{source:'/login.html',destination:'/login'},{source:'/registro.html',destination:'/registro'},{source:'/forgot-password.html',destination:'/forgot-password'},{source:'/reset-password.html',destination:'/reset-password'},{source:'/perfil-vendedor.html',destination:'/perfil-vendedor'},{source:'/detalle-producto.html',destination:'/detalle-producto'},{source:'/resultados.html',destination:'/resultados'},{source:'/index.html',destination:'/'}]} }
}
