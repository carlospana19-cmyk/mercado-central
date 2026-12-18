// Puente temporal para páginas todavía no migradas.
const fs = require('node:fs');
fs.mkdirSync('public',{recursive:true});
for (const item of fs.readdirSync('.', {withFileTypes:true})) {
  const name = item.name;
  if (item.isFile() && /^(robots\.txt|[\w.-]+\.(html|css|js|png|svg|ico|jpg|jpeg|webp|woff2|mp4|webmanifest))$/i.test(name)
      && !/^(index\.html|admin\.html|publicar\.html|editar-anuncio\.html|panel-unificado\.html|(?:login|registro|forgot-password|reset-password)\.html|perfil-vendedor\.html|detalle-producto\.html|resultados\.html|.*\.config\.js|.*\.test\.js)$/.test(name)) {
    fs.copyFileSync(name,'public/'+name);
  }
}
for (const dir of ['css','webfonts','i18n','images','img','assets','fonts','videos','js']) {
  if (fs.existsSync(dir)) fs.cpSync(dir,'public/'+dir,{recursive:true,filter:p=>!p.split(/[\\/]/).some(n=>n.startsWith('.')) && (!fs.statSync(p).isFile() || /\.(css|js|json|png|svg|ico|jpe?g|webp|woff2?|ttf|mp4|gif)$/i.test(p))});
}

// El sitio solo necesita estos dos fondos de la app.
const heroDir = 'mercadocentral_app/assets/images';
fs.mkdirSync('public/'+heroDir,{recursive:true});
for (const name of ['hero-portada.jpg','hero-tarjetas.jpg']) {
  fs.copyFileSync(heroDir+'/'+name,'public/'+heroDir+'/'+name);
}

// Reutilizar el marco HTML original y sus filtros sin duplicar los scripts.
const template = fs.readFileSync('resultados.html','utf8').split('<body>')[1].split('</body>')[0]
  .replace(/<script[^]*?<\/script>/g,'').trim()
fs.writeFileSync('results-shell.json', JSON.stringify(template))
if (!template.includes('<!-- Los resultados se insertan aquí con JavaScript -->')) throw Error('Falta el punto de inserción de resultados')

const detail = fs.readFileSync('detalle-producto.html','utf8').split('<body>')[1].split('</body>')[0]
  .replace(/<script[^]*?<\/script>/g,'').trim()
for (const id of ['product-name','product-price','gallery-wrapper','seller-line','product-description']) {
  if (!detail.includes('id="'+id+'"')) throw Error('Falta elemento: '+id)
}
fs.writeFileSync('detail-shell.json', JSON.stringify(detail))

const panel = fs.readFileSync('panel-unificado.html','utf8')
  .split('<body id="panel-unificado-page">')[1].split('</body>')[0]
  .replace(/<script[^]*?<\/script>/g,'')
  .replace('<main class="panel-unificado-container">','<main class="panel-unificado-container" inert>')
  .replace(/<form(?=\s)/g,'<form method="post"')
fs.writeFileSync('panel-shell.json',JSON.stringify(panel))

const edit = fs.readFileSync('editar-anuncio.html','utf8').split('<body>')[1].split('</body>')[0]
  .replace(/<script[^]*?<\/script>/g,'')
  .replace('<form id="edit-ad-form">','<form id="edit-ad-form" method="post" inert>')
if (!edit.includes('id="edit-ad-form" method="post" inert')) throw Error('Falta el formulario de edición')
fs.writeFileSync('edit-shell.json',JSON.stringify(edit))

const publish = fs.readFileSync('publicar.html','utf8').split('<body>')[1].split('</body>')[0]
  .replace(/<script[^]*?<\/script>/g,'')
  .replace('<form id="ad-form">','<form id="ad-form" method="post" inert>')
if (!publish.includes('id="ad-form" method="post" inert')) throw Error('Falta el formulario de publicación')
fs.writeFileSync('publish-shell.json',JSON.stringify(publish))

const admin = fs.readFileSync('admin.html','utf8')
const adminShell = admin.split('<body>')[1].split('</body>')[0].replace(/<script[^]*?<\/script>/g,'')
  .replace('<form id="form-generar-token">','<form id="form-generar-token" method="post">')
const adminStyle = admin.match(/<style>([^]*?)<\/style>/)[1]
fs.writeFileSync('admin-shell.json',JSON.stringify({html:adminShell,css:adminStyle}))
