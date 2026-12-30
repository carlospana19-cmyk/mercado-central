import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const engine=readFileSync(new URL('../i18n.js',import.meta.url),'utf8');
const core=readFileSync(new URL('../i18n/en-core.js',import.meta.url),'utf8');
test('selector uses immutable endonyms with language and translation protection',()=>{
 assert.match(engine,/sel\.className = 'notranslate'/);
 assert.match(engine,/sel\.setAttribute\('translate', 'no'\)/);
 assert.match(engine,/sel\.setAttribute\('data-no-i18n', ''\)/);
 assert.match(engine,/<option value="es" lang="es" translate="no">Español<\/option>/);
 assert.match(engine,/<option value="en" lang="en" translate="no">English<\/option>/);
});
test('sync repairs changed labels, preserves selected value and accessible language label',()=>{
 const fragment=engine.slice(engine.indexOf('    function syncSelectors()'),engine.indexOf('    /* ------------------------------ carga de diccionarios'));
 const attrs={}, selector={value:'en',options:[{value:'es',textContent:'Español'},{value:'en',textContent:'Español'}],setAttribute(k,v){attrs[k]=v}};
 const ctx={document:{querySelectorAll:()=>[selector]},lang:'es'};
 runInNewContext(fragment+'\nsyncSelectors()',ctx);
 assert.deepEqual(selector.options.map(x=>x.textContent),['Español','English']);assert.equal(selector.value,'es');assert.equal(attrs['aria-label'],'Idioma');
 ctx.lang='en';runInNewContext('syncSelectors()',ctx);assert.equal(selector.value,'en');assert.equal(attrs['aria-label'],'Language');
});
test('navigation has favorites translation and accurate search prompt',()=>{
 const dict={};runInNewContext(core,{mcI18nAdd(lang,entries){Object.assign(dict,entries)},mcI18nPattern(){}});
 assert.equal(dict.Favoritos,'Favorites');assert.equal(dict['Menú'],'Menu');assert.equal(dict['¿Qué buscas? Ej: propiedades, autos, servicios'],'What are you looking for? E.g. properties, cars, services');
});
test('manual language selection updates explicit language URL override',()=>{
 assert.match(engine,/current\.searchParams\.set\('lang', l\)/);assert.match(engine,/history\.replaceState/);
});
