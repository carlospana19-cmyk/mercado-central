export const authRoutes = ['login','registro','forgot-password','reset-password']
export function authMode(path) {
  const slug = path.replace(/^\//,'').replace(/\/$/,'').replace(/\.html$/,'')
  return authRoutes.includes(slug) ? slug : null
}
export function localReturn(value, origin) {
  if (!value) return null
  try {
    const target = new URL(value, origin)
    if (target.origin !== origin || target.username || target.password || !/^https?:$/.test(target.protocol)) return null
    return target.href
  } catch { return null }
}
