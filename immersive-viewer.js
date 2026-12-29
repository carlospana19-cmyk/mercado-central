import {parseImmersive, sceneConfig} from './immersive-data.js';

const libs = new Map();
function asset(tag, url) {
    if (libs.has(url)) return libs.get(url);
    const promise = new Promise((resolve,reject) => {
        const item = document.createElement(tag);
        if (tag === 'link') { item.rel='stylesheet'; item.href=url; }
        else { item.src=url; if (url.includes('model-viewer')) item.type='module'; }
        const timeout = setTimeout(fail,20000);
        function fail() { clearTimeout(timeout); item.remove(); reject(new Error('Biblioteca no disponible')); }
        item.onload=()=>{clearTimeout(timeout); resolve();};
        item.onerror=fail;
        document.head.append(item);
    }).catch(error => {libs.delete(url); throw error;});
    libs.set(url,promise);
    return promise;
}
function imageSize(url) {
    return new Promise((resolve,reject) => {
        const image = new Image();
        const timer = setTimeout(()=>reject(new Error('Tiempo de espera')),20000);
        image.onload=()=>{clearTimeout(timer); resolve([image.naturalWidth,image.naturalHeight]);};
        image.onerror=()=>{clearTimeout(timer); reject(new Error('Imagen no disponible'));};
        image.src=url;
    });
}
function button(label, action) {
    const b=document.createElement('button'); b.type='button'; b.textContent=label; b.onclick=action; return b;
}
function openDialog(title) {
    const dialog=document.createElement('dialog'); dialog.className='mc-immersive-dialog';
    const header=document.createElement('header');
    const heading=document.createElement('h2'); heading.textContent=title;
    header.append(heading,button('Cerrar',()=>dialog.close()));
    const stage=document.createElement('div'); stage.className='mc-immersive-stage';
    const status=document.createElement('p'); status.className='mc-immersive-status'; status.setAttribute('role','status');
    const controls=document.createElement('div'); controls.className='mc-immersive-controls';
    dialog.append(header,stage,status,controls);
    document.body.append(dialog); dialog.showModal();
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    return {dialog,stage,status,controls};
}
function showTour(points) {
    const {dialog,stage,status,controls}=openDialog('Recorrido 360°');
    let viewer, index=0, generation=0, timeout;
    const select=document.createElement('select'); select.setAttribute('aria-label','Ambiente');
    points.forEach((p,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=p.name;option.setAttribute("data-no-i18n","");select.append(option);});
    const prev=button('← Anterior',()=>load(index-1));
    const next=button('Siguiente →',()=>load(index+1));
    const retry=button('Reintentar',()=>load(index)); retry.hidden=true;
    controls.append(prev,select,next,retry);
    select.onchange=()=>load(Number(select.value));
    function destroy(){clearTimeout(timeout); if(viewer){viewer.destroy();viewer=null;} stage.replaceChildren();}
    dialog.addEventListener('close',()=>{generation++;destroy();},{once:true});
    async function load(i) {
        if(i<0 || i>=points.length) return;
        const token=++generation;
        destroy(); index=i; select.value=String(i); prev.disabled=i===0;next.disabled=i===points.length-1;
        retry.hidden=true;status.textContent='Cargando '+points[i].name+'…';
        const fail=()=>{if(token!==generation||!dialog.open)return;destroy();status.textContent='No se pudo abrir esta escena. Puedes cambiar de ambiente o reintentar.';retry.hidden=false;};
        try {
            const [size]=await Promise.all([imageSize(points[i].url),
                asset('link','https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum.css'),
                asset('script','https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum.js')]);
            if(token!==generation||!dialog.open)return;
            if(size[0]/size[1]<1.95 || size[0]/size[1]>8) throw new Error('No es una panorámica compatible');
            const config=sceneConfig(points,i,...size);
            viewer=window.pannellum.viewer(stage,config);
            viewer.on('error',()=>{if(token===generation){clearTimeout(timeout);status.textContent='No se pudo cargar la panorámica. Reintenta o cambia de ambiente.';retry.hidden=false;}});
            viewer.on('load',()=>{if(token===generation){clearTimeout(timeout);status.textContent=points[i].name+' · '+(config.vaov===180?'Esfera completa':'Panorama horizontal');}});
            timeout=setTimeout(()=>{if(token===generation){status.textContent='La panorámica está tardando. Puedes reintentar.';retry.hidden=false;}},30000);
        } catch {fail();}
    }
    load(0);
}
function showSpin(frames) {
    const {stage,status,controls}=openDialog('Giro exterior 360°');
    const img=document.createElement('img');img.alt='Vista del producto';img.draggable=false;
    stage.append(img);stage.classList.add('mc-spin-stage');
    let index=0,start=null;
    function move(delta){index=(index+delta+frames.length)%frames.length;status.textContent=(index+1)+' / '+frames.length+' · Desliza para girar';img.src=frames[index];}
    img.onerror=()=>{status.textContent='No se pudo cargar esta vista. Prueba otra.';};
    stage.onpointerdown=e=>{start=e.clientX;stage.setPointerCapture(e.pointerId);};
    stage.onpointermove=e=>{if(start===null)return;const steps=Math.trunc((e.clientX-start)/14);if(steps){start+=steps*14;move(steps);}};
    stage.onpointerup=stage.onpointercancel=()=>{start=null;};
    controls.append(button('← Vista anterior',()=>move(-1)),button('Vista siguiente →',()=>move(1)),button('Reintentar',()=>move(0)));
    move(0);
}
async function showModel(url) {
    const {dialog,stage,status,controls}=openDialog('Modelo 3D');
    let timer,generation=0;dialog.addEventListener('close',()=>{generation++;clearTimeout(timer);},{once:true});
    const load=async()=>{
        const token=++generation;clearTimeout(timer);stage.replaceChildren();status.textContent='Cargando modelo 3D…';
        try {
            await asset('script','https://cdn.jsdelivr.net/npm/@google/model-viewer@4.0.0/dist/model-viewer.min.js');
            if(!dialog.open||token!==generation)return;
            const model=document.createElement('model-viewer');
            model.setAttribute('alt','Modelo 3D del producto');model.setAttribute('camera-controls','');model.setAttribute('touch-action','pan-y');
            const fail=()=>{if(token!==generation)return;clearTimeout(timer);status.textContent='No se pudo cargar el modelo. Reintenta.';};
            model.addEventListener('load',()=>{if(token!==generation)return;clearTimeout(timer);status.textContent='Arrastra para girar y usa zoom para acercarte.';},{once:true});
            model.addEventListener('error',fail,{once:true});
            timer=setTimeout(fail,30000);stage.append(model);model.src=url;
        } catch {if(token===generation)status.textContent='Visor 3D no disponible. Reintenta.';}
    };
    controls.append(button('Reintentar',load));await load();
}
export function initImmersive(host, raw) {
    if(!host)return;
    host.querySelector('.mc-immersive-actions')?.remove();
    const {tour,spin,model}=parseImmersive(raw);
    if(!tour.length&&!spin.length&&!model)return;
    const row=document.createElement('div');row.className='mc-immersive-actions';
    if(tour.length)row.append(button('Recorrido 360°',()=>showTour(tour)));
    if(spin.length)row.append(button('Giro exterior 360°',()=>showSpin(spin)));
    if(model)row.append(button('Modelo 3D',()=>showModel(model)));
    host.append(row);
}
