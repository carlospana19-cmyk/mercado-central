// Shared Android-compatible upload format. This module never grants a paid plan.
import {attributesObject, MEDIA_KEYS, mediaUrl, parseImmersive} from './immersive-data.js';

export const LIMITS = Object.freeze({tour:12, spin:24, bytes:5*1024*1024});
export function paidPlan(plan) {
    return ['basico','premium','destacado','top'].includes(String(plan ?? '').trim().toLowerCase());
}
export function canEditInteractive(ad, now=Date.now()) {
    return paidPlan(ad?.featured_plan ?? ad?.selected_plan) &&
        (ad.featured_until == null || Date.parse(ad.featured_until)>now);
}
export function newDraft(raw={}) {
    const data=parseImmersive(raw);
    return {tour:data.tour.map(p=>({...p})),spin:data.spin.map(url=>({url})),
        model:data.model?{url:data.model}:null,dirty:false};
}
const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
export function imageType(file) {
    const ext=String(file.name).split('.').pop().toLowerCase();
    if (!types[ext] || file.size<12 || file.size>LIMITS.bytes || (file.type && file.type!==types[ext]))
        throw Error('Usa JPG, PNG o WebP de hasta 5 MB por foto.');
    return {ext,mime:types[ext]};
}
export async function validateImage(file, panorama=false, dimensions=decodeDimensions) {
    const {mime}=imageType(file);
    const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
    const valid=mime==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:
        mime==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v):
        String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
    if(!valid) throw Error('El contenido de la imagen no coincide con el formato.');
    const [w,h]=await dimensions(file);
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('No se pudo leer la imagen.');
    if(panorama&&(w/h<1.95||w/h>8))throw Error('Selecciona una panorámica equirectangular (2:1 para esfera completa).');
}
async function decodeDimensions(file) {
    const url=URL.createObjectURL(file);
    try {
        const img=new Image();
        await new Promise((resolve,reject)=>{
            img.onload=resolve;img.onerror=()=>reject(Error('No se pudo abrir la imagen.'));img.src=url;
        });
        return [img.naturalWidth,img.naturalHeight];
    } finally {URL.revokeObjectURL(url);}
}
export async function validateModel(file) {
    if(!/\.glb$/i.test(file.name)||file.size<20||file.size>LIMITS.bytes)throw Error('Elige un GLB 2.0 válido de hasta 5 MB.');
    const b=new DataView(await file.slice(0,12).arrayBuffer());
    if(b.getUint32(0,true)!==0x46546c67||b.getUint32(4,true)!==2||b.getUint32(8,true)!==file.size)
        throw Error('Elige un GLB 2.0 válido de hasta 5 MB.');
}
export function validateDraft(draft) {
    if(draft.tour.length>LIMITS.tour||draft.spin.length>LIMITS.spin||draft.spin.length===1)
        throw Error('El recorrido admite 12 ambientes y el giro entre 2 y 24 fotos.');
    for(const p of draft.tour)if(!p.name.trim()||p.name.length>96)throw Error('Escribe un nombre de hasta 96 caracteres para cada ambiente.');
}
export function sameSavedMedia(before,after) {
    const a=attributesObject(before),b=attributesObject(after);
    return MEDIA_KEYS.every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
}
export function createUpload(client,userId, stamp=globalThis.crypto.randomUUID()) {
    const bucket=client.storage.from('imagenes_anuncios'), paths=[];
    async function put(item,label,model=false) {
        if(!item.file) {
            const url=mediaUrl(item.url);
            if(!url)throw Error('Medio guardado no válido.');
            return url;
        }
        const {ext,mime}=model?{ext:'glb',mime:'model/gltf-binary'}:imageType(item.file);
        const path=userId+'/immersive-'+stamp+'-'+label+'.'+ext;
        const {error}=await bucket.upload(path,item.file,{contentType:mime,upsert:false});
        if(error)throw error;
        paths.push(path);
        const url=mediaUrl(bucket.getPublicUrl(path).data?.publicUrl);
        if(!url)throw Error('No se obtuvo URL pública.');
        return url;
    }
    return {
        async apply(draft,attrs) {
            validateDraft(draft);
            const next={...attrs};
            for(const k of MEDIA_KEYS)delete next[k];
            const tour=[];
            for (const [i,p] of draft.tour.entries())tour.push({nombre:p.name.trim(),url:await put(p,'pano-'+i)});
            const spin=[];
            for(const [i,p] of draft.spin.entries())spin.push(await put(p,'frame-'+i));
            if(tour.length)next[MEDIA_KEYS[0]]=tour;
            if(spin.length)next.fotos_360=spin;
            if(draft.model)next.modelo_3d=await put(draft.model,'model',true);
            return next;
        },
        async rollback() {
            if(paths.length)try {await bucket.remove([...paths]);} catch { /* don't mask original failure */ }
        }
    };
}
export async function readOwnedAd(client,id,userId) {
    const {data,error}=await client.from('anuncios').select('atributos_clave,featured_plan,selected_plan,featured_until')
        .eq('id',id).eq('user_id',userId).single();
    if(error||!data)throw Error('No se pudo comprobar el plan vigente del anuncio.');
    return data;
}
// Avoid changing media if the ad changes plan (or expires) before saving.
export function constrainPlan(query,ad) {
    for(const key of ['featured_plan','selected_plan','featured_until'])
        query=ad[key]==null?query.is(key,null):query.eq(key,ad[key]);
    if(ad.featured_until!=null)query=query.gt('featured_until',new Date().toISOString());
    return query;
}
export async function attachPublishedMedia(client,id,userId,draft) {
    const ad=await readOwnedAd(client,id,userId);
    if(!canEditInteractive(ad))throw Error('El anuncio no tiene un plan de pago vigente.');
    const upload=createUpload(client,userId);
    let submitted=false;
    try {
        const attrs=await upload.apply(draft,attributesObject(ad.atributos_clave));
        if(!canEditInteractive(ad))throw Error('El plan venció antes de guardar.');
        submitted=true;
        const {data,error}=await constrainPlan(client.from('anuncios').update({atributos_clave:JSON.stringify(attrs)})
            .eq('id',id).eq('user_id',userId),ad).select('id').maybeSingle();
        if(error||!data) {
            // On ambiguous network errors keep uploaded files: the update may have committed.
            if(!error || error.code)await upload.rollback();
            throw Error('No se pudieron guardar los medios interactivos.');
        }
    } catch(error) {
        if(!submitted)await upload.rollback();
        throw error;
    }
}

function node(tag,text,cls) {
    const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;
}
function btn(text,action) {const b=node('button',text,'mc-media-btn');b.type='button';b.onclick=action;return b;}
export function mountImmersiveEditor(host, {raw={},enabled=()=>false,allowDiscard=false}={}) {
    const draft=newDraft(raw);
    if(!host)return {draft,refresh(){},lock(){}};
    let locked=false,busy=false, urls=[];
    const status=node('p','','mc-media-status');status.setAttribute('role','status');
    const notice=node('p','','mc-media-note');
    const controls=node('div',null,'mc-media-fields');
    host.append(node('h3','Contenido interactivo (opcional)'),notice,controls,status);
    function active(){return !locked&&!busy&&enabled();}
    function image(item) {
        const img=node('img');img.alt='Vista del archivo';img.loading='lazy';
        if(item.file){const url=URL.createObjectURL(item.file);urls.push(url);img.src=url;}else img.src=item.url;
        return img;
    }
    function reorder(list,i,delta){if(!active())return;const next=i+delta;if(next<0||next>=list.length)return;
        [list[i],list[next]]=[list[next],list[i]];changed();}
    function changed(){draft.dirty=true;render();}
    async function pick(action) {
        if(!active())return;
        busy=true;status.textContent='Validando archivos…';render();
        try{await action();status.textContent='Archivos listos para guardar.';}
        catch(e){status.textContent=e.message||'No se pudo leer el archivo.';}
        finally{busy=false;render();}
    }
    function picker(label,accept,multiple,action) {
        const input=node('input');input.type='file';input.accept=accept;input.multiple=multiple;input.hidden=true;
        input.onchange=()=>{const files=[...input.files];input.value='';if(files.length)pick(()=>action(files));};
        const b=btn(label,()=>input.click());return [b,input];
    }
    function render() {
        for(const url of urls)URL.revokeObjectURL(url);urls=[];controls.replaceChildren();
        notice.textContent=enabled()?'Añade panorámicas ya unidas, fotos ordenadas de un giro o un GLB. No reemplazan la portada.':'Disponible con Básico, Premium o Destacado vigente. Los medios existentes se conservan.';
        const tour=node('div',null,'mc-media-section');tour.append(node('h4','Recorrido 360° · '+draft.tour.length+'/12'));
        tour.append(...picker('Añadir panorámica','image/jpeg,image/png,image/webp',true,async files=>{
            if(files.length+draft.tour.length>LIMITS.tour)throw Error('Máximo 12 ambientes.');
            for(const file of files)await validateImage(file,true);
            if(!enabled()||locked)throw Error('El plan no permite guardar estos archivos.');
            for(const file of files)draft.tour.push({name:'Ambiente '+(draft.tour.length+1),file});changed();
        }));
        for(const [i,p] of draft.tour.entries()) {
            const row=node('div',null,'mc-media-row'), name=node('input');
            name.type='text';name.maxLength=96;name.value=p.name;name.setAttribute('aria-label','Nombre del ambiente '+(i+1));
            name.oninput=()=>{if(active()){p.name=name.value;draft.dirty=true;}};
            row.append(image(p),name,btn('↑',()=>reorder(draft.tour,i,-1)),btn('↓',()=>reorder(draft.tour,i,1)),btn('Quitar',()=>{if(active()){draft.tour.splice(i,1);changed();}}));
            tour.append(row);
        }
        const spin=node('div',null,'mc-media-section');spin.append(node('h4','Giro exterior · '+draft.spin.length+'/24'));
        spin.append(...picker('Seleccionar fotos del giro','image/jpeg,image/png,image/webp',true,async files=>{
            if(files.length<2||files.length>LIMITS.spin)throw Error('Selecciona entre 2 y 24 fotos.');
            for(const file of files)await validateImage(file);
            if(!enabled()||locked)throw Error('El plan no permite guardar estos archivos.');
            draft.spin=files.map(file=>({file}));changed();
        }));
        if(draft.spin.length)spin.append(btn('Quitar giro',()=>{if(active()){draft.spin=[];changed();}}));
        for(const [i,p] of draft.spin.entries()){
            const row=node('div',null,'mc-media-row');row.append(image(p),node('span','Foto '+(i+1)),
                btn('↑',()=>reorder(draft.spin,i,-1)),btn('↓',()=>reorder(draft.spin,i,1)));spin.append(row);
        }
        const model=node('div',null,'mc-media-section');model.append(node('h4','Modelo 3D · GLB'));
        model.append(...picker('Seleccionar GLB','.glb',false,async ([file])=>{await validateModel(file);
            if(!enabled()||locked)throw Error('El plan no permite guardar este archivo.');
            draft.model={file};changed();}));
        if(draft.model)model.append(node('p',draft.model.file?.name||'Modelo guardado'),btn('Quitar modelo',()=>{if(active()){draft.model=null;changed();}}));
        controls.append(tour,spin,model);
        for(const el of controls.querySelectorAll('button,input'))el.disabled=!active();
        if(draft.tour.length>=LIMITS.tour)tour.querySelector('button').disabled=true;
        if(allowDiscard && !locked && !busy && (draft.tour.length||draft.spin.length||draft.model))controls.append(btn('Descartar todo el contenido interactivo',()=>{draft.tour=[];draft.spin=[];draft.model=null;changed();}));
    }
    render();
    return {draft,refresh:render,lock(value){locked=value;render();},get busy(){return busy;}};
}
