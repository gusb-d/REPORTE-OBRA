// Normaliza hostname y sitePath de config.js (acepta "https://", "/" de más, etc.)
import config from '../config.js'

export function sitio() {
  const hostname = String(config.sharepoint.hostname || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
  let sitePath = String(config.sharepoint.sitePath || '').trim().replace(/\/+$/, '')
  if (sitePath && !sitePath.startsWith('/')) sitePath = '/' + sitePath
  return { hostname, sitePath, url: `https://${hostname}${sitePath}` }
}
