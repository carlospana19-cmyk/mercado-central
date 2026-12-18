// messages-logic.js — Fase 4C: buzón + chat en vivo dentro del panel
import { supabase } from './supabase-client.js';
import { sendMessage } from './chat-logic.js';

let me = null;
let conversations = [];
let currentConvId = null;
let openRequest = 0;
let channelConv = null, channelGlobal = null;
const PLACEHOLDER = 'img/placeholder.jpg';

const esc = s => { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; };
const otherOf = c => c.comprador_id === me.id ? c.vendedor : c.comprador;
const nameOf = c => { const o = otherOf(c); return o?.nombre_negocio || o?.nombre_completo || 'Usuario'; };
const adImgOf = c => c.anuncios?.url_portada || (Array.isArray(c.anuncios?.url_galeria) && c.anuncios.url_galeria[0]) || PLACEHOLDER;

const CONV_SELECT = `
  id, anuncio_id, comprador_id, vendedor_id, ultimo_mensaje_at,
  anuncios(titulo, url_portada, url_galeria),
  comprador:profiles!conversaciones_comprador_id_fkey(nombre_negocio, nombre_completo, url_foto_perfil),
  vendedor:profiles!conversaciones_vendedor_id_fkey(nombre_negocio, nombre_completo, url_foto_perfil)
`;

export async function initMessagesSection(user){
  if(!user || me || !document.getElementById('convs-list')) return;
  me = user;

  bindChatForm();
  await loadConversations();
  subscribeGlobal();
  window.updateMessagesBadge?.();

  // Deep-link: ?chat=<id> abre conversación; ?tab=mensajes abre el buzón
  const params = new URLSearchParams(window.location.search);
  const target = params.get('chat');
  if(target){
    document.querySelector('.tab-btn[data-tab="mensajes"]')?.click();
    await openConversation(target);
  } else if(params.get('tab') === 'mensajes'){
    document.querySelector('.tab-btn[data-tab="mensajes"]')?.click();
  }
}

async function loadConversations(){
  const listEl = document.getElementById('convs-list');
  const { data, error } = await supabase
    .from('conversaciones')
    .select(CONV_SELECT)
    .or(`comprador_id.eq.${me.id},vendedor_id.eq.${me.id}`)
    .order('ultimo_mensaje_at', { ascending:false })
    .limit(50);

  if(error){ console.error('Error cargando conversaciones:', error); listEl.innerHTML = '<p class="chat-loading">Error al cargar conversaciones.</p>'; return; }
  conversations = data || [];

  // Conteo de no leídos por conversación
  const unreadMap = {};
  if(conversations.length){
    const { data: unread } = await supabase
      .from('mensajes')
      .select('conversacion_id')
      .in('conversacion_id', conversations.map(c=>c.id))
      .eq('leido', false)
      .neq('emisor_id', me.id);
    (unread||[]).forEach(m=>{ unreadMap[m.conversacion_id]=(unreadMap[m.conversacion_id]||0)+1; });
  }

  if(!conversations.length){
    listEl.innerHTML = `<div class="convs-empty"><i class="fas fa-comments"></i>
      <p>Aún no tienes conversaciones</p>
      <span>Cuando alguien se interese por un anuncio tuyo —o tú por uno— el chat aparecerá aquí.</span></div>`;
    return;
  }

  listEl.innerHTML = conversations.map(c=>{
    const n = unreadMap[c.id]||0;
    return `<button class="conv-item ${c.id===currentConvId?'active':''}" data-conv="${c.id}">
      <img class="conv-ad-img" src="${adImgOf(c)}" alt="" onerror="this.src='${PLACEHOLDER}'">
      <div class="conv-info">
        <span class="conv-name">${esc(nameOf(c))}</span>
        <span class="conv-ad-title">${esc(c.anuncios?.titulo||'Anuncio')}</span>
      </div>
      ${n?`<span class="conv-unread">${n}</span>`:''}
    </button>`;
  }).join('');

  listEl.querySelectorAll('.conv-item').forEach(btn=>{
    btn.addEventListener('click', ()=> openConversation(btn.dataset.conv));
  });
}

async function openConversation(convId){
  const request = ++openRequest;
  let conv = conversations.find(c=>String(c.id)===convId);
  if(!conv){
    const { data } = await supabase.from('conversaciones').select(CONV_SELECT).eq('id',convId)
      .or(`comprador_id.eq.${me.id},vendedor_id.eq.${me.id}`).maybeSingle();
    if(request !== openRequest || !data) return;
    conversations.push(data); conv = data;
  }
  if(channelConv){
    supabase.removeChannel(channelConv);
    channelConv = null;
  }
  currentConvId = convId;

  document.getElementById('messages-layout').classList.add('chat-open');
  document.getElementById('chat-empty').style.display = 'none';
  document.getElementById('chat-active').style.display = 'flex';

  const other = otherOf(conv);
  const avatarCandidates = [other?.url_foto_perfil, adImgOf(conv), PLACEHOLDER]
    .filter((src, index, sources) => src && sources.indexOf(src) === index);
  document.getElementById('chat-header').innerHTML = `
    <button class="chat-back" id="chat-back" aria-label="Volver"><i class="fas fa-arrow-left"></i></button>
    <img class="chat-avatar" id="chat-avatar" alt="">
    <span class="chat-avatar chat-avatar-ph" id="chat-avatar-placeholder" style="display:none"><i class="fas fa-user"></i></span>
    <div class="chat-header-info">
      <strong>${esc(nameOf(conv))}</strong>
      <span>${esc(conv.anuncios?.titulo||'')}</span>
    </div>
    <button class="chat-delete-conversation" id="chat-delete-conversation" type="button" aria-label="Eliminar conversación" title="Eliminar conversación">
      <i class="fas fa-trash-alt" aria-hidden="true"></i>
    </button>`;
  const avatarImage = document.getElementById('chat-avatar');
  const avatarPlaceholder = document.getElementById('chat-avatar-placeholder');
  let avatarSourceIndex = 0;
  avatarImage.addEventListener('error', () => {
    avatarSourceIndex += 1;
    if(avatarSourceIndex < avatarCandidates.length){
      avatarImage.src = avatarCandidates[avatarSourceIndex];
    } else {
      avatarImage.hidden = true;
      avatarPlaceholder.style.display = 'grid';
    }
  });
  avatarImage.src = avatarCandidates[0] || PLACEHOLDER;
  document.getElementById('chat-back').addEventListener('click', ()=>{
    document.getElementById('messages-layout').classList.remove('chat-open');
  });
  document.getElementById('chat-delete-conversation').addEventListener('click', ()=>{
    mcBorrarConversacion(convId);
  });

  document.querySelectorAll('.conv-item').forEach(b=>b.classList.toggle('active', b.dataset.conv===convId));
  await loadMessages(convId, request);
  if(request === openRequest && currentConvId === convId) subscribeConversation(convId);
}

async function loadMessages(convId, request){
  const box = document.getElementById('chat-messages');
  box.innerHTML = '<p class="chat-loading">Cargando mensajes…</p>';
  const { data, error } = await supabase
    .from('mensajes')
    .select('id, emisor_id, contenido, created_at, borrado')
    .eq('conversacion_id', convId)
    .order('created_at', { ascending:true })
    .limit(200);
  if(request !== openRequest || currentConvId !== convId) return;
  if(error){ box.innerHTML = '<p class="chat-loading">Error al cargar mensajes.</p>'; return; }
  box.innerHTML = '';
  (data||[]).forEach(appendMessage);
  box.scrollTop = box.scrollHeight;
  // Marcar como leídos los que me llegaron
  supabase.from('mensajes')
    .update({ leido:true })
    .eq('conversacion_id', convId)
    .eq('leido', false)
    .neq('emisor_id', me.id)
    .then(async ({ error })=>{
      if(error) return;
      await loadConversations();
      window.updateMessagesBadge?.();
    });
}

function appendMessage(msg){
  const box = document.getElementById('chat-messages');
  if(box.querySelector(`[data-msg-id="${msg.id}"]`)) return; // anti-duplicado
  const mine = msg.emisor_id === me.id;
  const el = document.createElement('div');
  el.className = 'chat-bubble-row ' + (mine ? 'mine' : 'theirs');
  el.dataset.msgId = msg.id;
  const time = new Date(msg.created_at).toLocaleTimeString(window.mcLang === 'en' ? 'en-US' : 'es-PA', { hour:'2-digit', minute:'2-digit' });
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';
  if(msg.borrado){
    markMessageDeleted(el);
  } else {
    const content = document.createElement('span');
    content.className = 'chat-message-content';
    content.textContent = msg.contenido ?? '';
    bubble.appendChild(content);
    const timestamp = document.createElement('span');
    timestamp.className = 'chat-time';
    timestamp.textContent = time;
    bubble.appendChild(timestamp);
    el.appendChild(bubble);

    if(mine) addDeleteButton(el, msg.id);
  }
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
}

function markMessageDeleted(message){
  if(!message || message.dataset.deleted === 'true') return;
  message.dataset.deleted = 'true';
  message.replaceChildren();
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble chat-bubble-deleted';
  bubble.textContent = 'Mensaje eliminado';
  message.appendChild(bubble);
}

function mcDialogoConfirmar(
  titulo = 'Eliminar mensaje',
  texto = 'Se ocultará para los dos. ¿Continuar?',
  boton = 'Eliminar'
){
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:99999';
    overlay.innerHTML = `
      <div role="dialog" aria-modal="true" aria-labelledby="mc-dialog-title" style="background:#fff;border-radius:16px;max-width:340px;width:90%;padding:20px;box-shadow:0 10px 30px rgba(0,0,0,.25)">
        <h3 id="mc-dialog-title" style="margin:0 0 8px;font-size:17px;color:#222">${titulo}</h3>
        <p style="margin:0 0 18px;font-size:14px;color:#555">${texto}</p>
        <div style="display:flex;gap:10px;justify-content:flex-end">
          <button type="button" data-action="cancel" style="padding:8px 16px;border-radius:20px;border:1px solid #ccc;background:#fff;font-size:14px;cursor:pointer">Cancelar</button>
          <button type="button" data-action="confirm" style="padding:8px 16px;border-radius:20px;border:none;background:#1F2937;color:#fff;font-size:14px;cursor:pointer">${boton}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const close = confirmed => {
      document.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      resolve(confirmed);
    };
    const onKeyDown = event => {
      if(event.key === 'Escape') close(false);
    };
    overlay.querySelector('[data-action="cancel"]').addEventListener('click', () => close(false));
    overlay.querySelector('[data-action="confirm"]').addEventListener('click', () => close(true));
    overlay.addEventListener('click', event => {
      if(event.target === overlay) close(false);
    });
    document.addEventListener('keydown', onKeyDown);
    overlay.querySelector('[data-action="confirm"]').focus();
  });
}

async function mcBorrarConversacion(idConv){
  if(!(await mcDialogoConfirmar(
    'Eliminar conversación',
    'Se borrará toda la conversación para los dos. ¿Continuar?',
    'Eliminar'
  ))) return;

  try{
    const { data, error } = await supabase.rpc('fn_borrar_conversacion', {
      p_conversacion_id: String(idConv)
    });
    if(error){
      alert('No se pudo eliminar: ' + error.message);
      return;
    }
    if(data === 'ok'){
      window.location.reload();
    } else if(data === 'no_autorizado'){
      alert('No puedes eliminar esta conversación.');
    } else {
      alert('No se pudo eliminar (' + data + ').');
    }
  }catch(error){
    console.error('Error eliminando conversación:', error);
    alert('No se pudo eliminar la conversación. Intenta de nuevo.');
  }
}

function addDeleteButton(message, messageId){
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chat-delete-message';
  button.title = 'Eliminar mensaje';
  button.setAttribute('aria-label', 'Eliminar mensaje');
  button.innerHTML = '<i class="fas fa-trash-alt" aria-hidden="true"></i>';
  button.addEventListener('click', async event => {
    event.stopPropagation();
    if(!(await mcDialogoConfirmar())) return;

    try{
      const { data, error } = await supabase.rpc('fn_borrar_mensaje', {
        p_mensaje_id: String(messageId)
      });
      if(error){
        alert('No se pudo eliminar: ' + error.message);
        return;
      }
      if(data === 'ok'){
        markMessageDeleted(message);
      } else if(data === 'no_autorizado'){
        alert('Solo puedes eliminar los mensajes que tú escribiste.');
      } else {
        alert('No se pudo eliminar (' + data + ').');
      }
    }catch(error){
      console.error('Error eliminando mensaje:', error);
      alert('No se pudo eliminar el mensaje. Intenta de nuevo.');
    }
  });
  message.appendChild(button);
}

function subscribeConversation(convId){
  if(channelConv) supabase.removeChannel(channelConv);
  channelConv = supabase.channel('conv-'+convId)
    .on('postgres_changes',
      { event:'INSERT', schema:'public', table:'mensajes', filter:`conversacion_id=eq.${convId}` },
      payload => { if(currentConvId === convId) appendMessage(payload.new); })
    .on('postgres_changes',
      { event:'UPDATE', schema:'public', table:'mensajes', filter:`conversacion_id=eq.${convId}` },
      payload => {
        if(currentConvId === convId && payload.new?.borrado){
          const message = document.querySelector(`[data-msg-id="${payload.new.id}"]`);
          if(message) markMessageDeleted(message);
        }
      })
    .subscribe();
}

function subscribeGlobal(){
  if(channelGlobal) return;
  channelGlobal = supabase.channel('mc-buzon')
    .on('postgres_changes', { event:'INSERT', schema:'public', table:'mensajes' }, payload => {
      if(String(payload.new.conversacion_id) !== currentConvId) loadConversations();
    })
    .on('postgres_changes', { event:'UPDATE', schema:'public', table:'conversaciones' }, () => loadConversations())
    .on('postgres_changes', { event:'DELETE', schema:'public', table:'conversaciones' }, payload => {
      if(String(payload.old?.id ?? '') === currentConvId){
        currentConvId = null;
        if(channelConv){
          supabase.removeChannel(channelConv);
          channelConv = null;
        }
        document.getElementById('messages-layout').classList.remove('chat-open');
        document.getElementById('chat-active').style.display = 'none';
        document.getElementById('chat-empty').style.display = '';
      }
      loadConversations();
    })
    .subscribe();
}

function bindChatForm(){
  const form = document.getElementById('chat-form');
  if(!form || form.dataset.bound) return;
  form.dataset.bound = 'true';
  form.addEventListener('submit', async e=>{
    e.preventDefault();
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if(!text || !currentConvId || form.dataset.sending) return;
    const conversationId = currentConvId;
    const submit = form.querySelector('button[type="submit"]');
    form.dataset.sending = 'true';
    if(submit) submit.disabled = true;
    input.value = '';
    try{
      const msg = await sendMessage(conversationId, text);
      if(currentConvId === conversationId) appendMessage(msg);
      loadConversations();
    }catch(err){
      console.error('Error enviando:', err);
      if(currentConvId === conversationId && !input.value) input.value = text;
      alert('No se pudo enviar el mensaje.');
    }finally{
      delete form.dataset.sending;
      if(submit) submit.disabled = false;
    }
  });
}
