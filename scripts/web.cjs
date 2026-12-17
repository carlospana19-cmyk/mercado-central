// Puente temporal para páginas todavía no migradas.
const fs = require('node:fs');
fs.mkdirSync('public',{recursive:true});
for (const item of fs.readdirSync('.', {withFileTypes:true})) {
  const name = item.name;
  if (item.isFile() && /^(robots\.txt|[\w.-]+\.(html|css|js|png|svg|ico|jpg|jpeg|webp|woff2|mp4|webmanifest))$/i.test(name)
      && !/^(index\.html|.*\.config\.js|.*\.test\.js)$/.test(name)) {
    fs.copyFileSync(name,'public/'+name);
  }
}
for (const dir of ['css','webfonts','i18n','images','img','assets','fonts','videos','js']) {
  if (fs.existsSync(dir)) fs.cpSync(dir,'public/'+dir,{recursive:true,filter:p=>!p.split(/[\\/]/).some(n=>n.startsWith('.')) && (!fs.statSync(p).isFile() || /\.(css|js|json|png|svg|ico|jpe?g|webp|woff2?|ttf|mp4|gif)$/i.test(p))});
}
