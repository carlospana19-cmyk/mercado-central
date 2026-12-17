import {supabase} from './supabase-client.js'
import {COLUMNAS_TARJETA} from './utilidades-ui.js'
import {tarjetaAnuncioHTML} from './tarjeta-anuncio.js'
import {toggleLike} from './likes-logic.js'

const grid = document.getElementById('results-container')
const status = document.getElementById('favorites-status')
const more = document.getElementById('favorites-more')
const pageSize = 24
let userId
let lastFavorite
let moreAvailable = false
let pending = false

function showStatus(message) {
  status.textContent = message
  more.hidden = !moreAvailable
}

async function loadPage() {
  if (pending || !userId) return
  pending = true
  more.disabled = true
  try {
    let request = supabase.from('likes')
      .select('anuncio_id,anuncios!inner('+COLUMNAS_TARJETA+',imagenes(url_imagen))')
      .eq('user_id', userId)
      .eq('anuncios.activo', true)
      .order('anuncio_id', {ascending:false})
      .limit(pageSize+1)
    if (lastFavorite !== undefined) request = request.lt('anuncio_id', lastFavorite)
    const {data,error} = await request
    if (error) throw error
    const page = data.slice(0,pageSize)
    grid.insertAdjacentHTML('beforeend',page.map(row=>tarjetaAnuncioHTML(row.anuncios)).join(''))
    moreAvailable = data.length > pageSize
    if (page.length) lastFavorite = page.at(-1).anuncio_id
    for (const button of grid.querySelectorAll('.like-btn:not([data-favorite-ready])')) {
      button.dataset.favoriteReady = 'true'
      button.classList.add('liked')
      button.dataset.liked = 'true'
      button.title = 'Quitar de favoritos'
      button.setAttribute('aria-label','Quitar de favoritos')
      button.querySelector('i').className = 'fas fa-heart'
      button.querySelector('.likes-count').hidden = true
    }
    showStatus(grid.children.length ? '' : 'No tienes anuncios favoritos disponibles.')
  } catch {
    moreAvailable = true
    showStatus('No se pudieron cargar tus favoritos. Intenta de nuevo.')
  } finally {
    pending = false
    more.disabled = false
  }
}

async function removeFavorite(button) {
  if (button.disabled) return
  button.disabled = true
  try {
    const result = await toggleLike(button.dataset.anuncioId)
    if (!result || result.liked !== false) throw Error('No se confirmó la eliminación')
    button.closest('.mc-card').remove()
    if (!grid.children.length && moreAvailable) await loadPage()
    else showStatus(grid.children.length ? 'Anuncio quitado de favoritos.' : 'No tienes anuncios favoritos disponibles.')
  } catch {
    showStatus('No se pudo quitar el anuncio. Intenta de nuevo.')
  } finally { button.disabled = false }
}

grid.addEventListener('click', event => {
  const button = event.target.closest('.like-btn')
  if (button) {
    event.preventDefault()
    void removeFavorite(button)
    return
  }
  if (event.target.closest('button,a,input')) return
  const card = event.target.closest('.mc-card:not(.card-sold)')
  if (card?.dataset.url) window.location.href = card.dataset.url
})

grid.addEventListener('keydown', event => {
  if (!['Enter',' '].includes(event.key) || !event.target.matches('.mc-card:not(.card-sold)')) return
  event.preventDefault()
  window.location.href = event.target.dataset.url
})

more.addEventListener('click',loadPage)
async function start() {
  try {
    const {data,error} = await supabase.auth.getUser()
    if (error && error.name !== 'AuthSessionMissingError') throw error
    if (!data?.user) {
      window.location.replace('/login.html?redirect=%2Ffavoritos.html')
      return
    }
    userId = data.user.id
    await loadPage()
  } catch { showStatus('No se pudo comprobar tu sesión. Recarga la página para reintentar.') }
}
void start()
