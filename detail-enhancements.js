import {supabase} from './supabase-client.js';
import {rebajaHTML} from './utilidades-ui.js';
import {initReportAd} from './report-ad.js';
async function enhanceDetail(){
    const id=new URLSearchParams(location.search).get('id');
    const host=document.getElementById('report-ad');
    const price=document.getElementById('product-price');
    if(!id||!/^\d{1,18}$/.test(id)||!host||!price)return;
    try {
        const {data:ad,error}=await supabase.from('anuncios').select('id,user_id,precio,precio_original,is_sold').eq('id',id).eq('activo',true).maybeSingle();
        if(error||!ad)return;
        document.querySelector('.detail-price-drop')?.remove();
        const discount=rebajaHTML(ad);
        if(discount)price.insertAdjacentHTML('afterend','<div class="detail-price-drop">'+discount+'</div>');
        initReportAd(ad);
    } catch(error) {console.warn('No se pudieron cargar reportes y rebajas del detalle',error);}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',enhanceDetail,{once:true});else enhanceDetail();
