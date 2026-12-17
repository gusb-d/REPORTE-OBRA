// Cliente REST de SharePoint. Se usa para "Datos adjuntos" y usuarios del sitio,
// porque Microsoft Graph no los maneja (o depende del idioma del sitio).
import { obtenerToken, obtenerTokenSharePoint } from '../auth/msal'
import { sitio } from '../utils/sitio'
import { log } from './log'
import { ErrorApi } from './graph'

interface OpcionesSp { method?: string; body?: BodyInit | object; headers?: Record<string, string>; como?: 'json' | 'blob'; scopes?: string[] }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function sp<T = any>(ruta: string, { method = 'GET', body, headers = {}, como = 'json', scopes }: OpcionesSp = {}): Promise<T> {
  const url = `${sitio().url}/_api${ruta}`
  // Un objeto simple se manda como JSON (odata=nometadata)
  const esObjeto = body !== undefined && body !== null && Object.getPrototypeOf(body) === Object.prototype
  const cuerpo = (esObjeto ? JSON.stringify(body) : body) as BodyInit | undefined
  if (esObjeto) headers = { 'Content-Type': 'application/json;odata=nometadata', ...headers }
  for (let intento = 0; intento < 4; intento++) {
    const token = scopes ? await obtenerToken(scopes) : await obtenerTokenSharePoint()
    const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json;odata=nometadata', ...headers }, body: cuerpo })
    if (res.status === 429 || res.status === 503) {
      await new Promise((r) => setTimeout(r, Number(res.headers.get('Retry-After') || 2) * 1000))
      continue
    }
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`
      try {
        const j = await res.json()
        msg = j?.['odata.error']?.message?.value || j?.error?.message?.value || j?.error?.message || msg
      } catch { /* sin cuerpo */ }
      log.error('sharepoint.error', { metodo: method, ruta: ruta.split('?')[0], status: res.status, mensaje: msg })
      throw new ErrorApi(msg, res.status)
    }
    if (como === 'blob') return (await res.blob()) as T
    const txt = await res.text()
    return (txt ? JSON.parse(txt) : null) as T
  }
  throw new Error('SharePoint no respondió (demasiadas solicitudes). Intenta de nuevo.')
}

/** Texto seguro para usar dentro de '...' en una URL de REST. */
export const literal = (t: string) => encodeURIComponent(String(t).replace(/'/g, "''"))
export const rutaListaSP = (titulo: string) => `/web/lists/getbytitle('${literal(titulo)}')`
