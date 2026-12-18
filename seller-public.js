export const PAGE_SIZE = 24
export const publicFields = 'nombre_negocio,nombre_completo,url_foto_perfil'
export const validSeller = id => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id || '')
export const displayName = profile => profile.nombre_negocio || profile.nombre_completo || 'Vendedor'
export const countText = n => n === 1 ? '1 anuncio activo' : n+' anuncios activos'
export function since(date) {
  if (!date || !Number.isFinite(Date.parse(date))) return ''
  return 'Anuncios activos desde '+new Intl.DateTimeFormat('es-PA',{month:'long',year:'numeric',timeZone:'America/Panama'}).format(new Date(date))
}
