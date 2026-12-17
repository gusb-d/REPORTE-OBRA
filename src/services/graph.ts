// Cliente mínimo de Microsoft Graph (fetch + reintentos + paginación).
// Para migrar al ERP en C# solo se reemplaza la carpeta /repos.
import { obtenerToken } from '../auth/msal'
import { sitio } from '../utils/sitio'
import { log } from './log'

const BASE = 'https://graph.microsoft.com/v1.0'

export interface OpcionesGraph {
  method?: string
  body?: unknown
  headers?: Record<string, string>
  raw?: boolean
  scopes?: string[]
}

export class ErrorApi extends Error {
  constructor(mensaje: string, public status: number) { super(mensaje) }
}

const esBinario = (b: unknown) => b instanceof Blob || b instanceof ArrayBuffer

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function graph<T = any>(ruta: string, { method = 'GET', body, headers = {}, raw = false, scopes }: OpcionesGraph = {}): Promise<T> {
  const url = ruta.startsWith('http') ? ruta : BASE + ruta
  const esJson = body !== undefined && !esBinario(body)

  for (let intento = 0; intento < 4; intento++) {
    const token = await obtenerToken(scopes)
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Prefer: 'HonorNonIndexedQueriesWarningMayFailRandomly',
        ...(esJson ? { 'Content-Type': 'application/json' } : {}),
        ...headers
      },
      body: esJson ? JSON.stringify(body) : (body as BodyInit | undefined)
    })
    if (res.status === 429 || res.status === 503) {
      log.aviso('graph.limite', { status: res.status, intento })
      await new Promise((r) => setTimeout(r, Number(res.headers.get('Retry-After') || 2) * 1000))
      continue
    }
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`
      try { msg = (await res.json())?.error?.message || msg } catch { /* sin cuerpo */ }
      log.error('graph.error', { metodo: method, ruta: url.replace(BASE, '').split('?')[0], status: res.status, mensaje: msg })
      throw new ErrorApi(msg, res.status)
    }
    if (raw) return res as T
    if (res.status === 204 || res.status === 202) return null as T
    const txt = await res.text()
    return (txt ? JSON.parse(txt) : null) as T
  }
  throw new Error('Microsoft Graph no respondió (demasiadas solicitudes). Intenta de nuevo.')
}

/** Recorre todas las páginas (@odata.nextLink). */
export async function graphTodo<T = any>(ruta: string): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const salida: T[] = []
  let url: string | undefined = ruta
  while (url) {
    const r: { value?: T[]; '@odata.nextLink'?: string } = await graph(url)
    salida.push(...(r.value || []))
    url = r['@odata.nextLink']
  }
  return salida
}

// ---------- Sitio, listas y biblioteca (con caché) ----------
let _siteId: string | null = null
export async function siteId(): Promise<string> {
  if (!_siteId) {
    const { hostname, sitePath } = sitio()
    _siteId = (await graph<{ id: string }>(sitePath ? `/sites/${hostname}:${sitePath}` : `/sites/${hostname}`)).id
  }
  return _siteId
}

export const rutaLista = async (nombre: string) => `/sites/${await siteId()}/lists/${encodeURIComponent(nombre)}`

export interface Columna { name: string; displayName: string; indexed?: boolean; readOnly?: boolean; [tipo: string]: unknown }
const _columnas: Record<string, Record<string, Columna>> = {}

/** Columnas de una lista: { nombreInterno: definición } */
export async function columnasLista(nombre: string) {
  if (!_columnas[nombre]) {
    const cols = await graphTodo<Columna>(`${await rutaLista(nombre)}/columns`)
    _columnas[nombre] = Object.fromEntries(cols.map((c) => [c.name, c]))
  }
  return _columnas[nombre]
}
export const olvidarColumnas = (nombre: string) => { delete _columnas[nombre] }

const _drives: Record<string, string> = {}
/** Id de una biblioteca de documentos del sitio (vacío = la principal). */
export async function driveId(nombre = ''): Promise<string> {
  if (!_drives[nombre]) {
    const sid = await siteId()
    if (!nombre) _drives[nombre] = (await graph<{ id: string }>(`/sites/${sid}/drive?$select=id`)).id
    else {
      const d = (await graphTodo<{ id: string; name: string }>(`/sites/${sid}/drives?$select=id,name`)).find((x) => x.name.toLowerCase() === nombre.toLowerCase())
      if (!d) throw new Error(`No existe la biblioteca "${nombre}" en el sitio.`)
      _drives[nombre] = d.id
    }
  }
  return _drives[nombre]
}
