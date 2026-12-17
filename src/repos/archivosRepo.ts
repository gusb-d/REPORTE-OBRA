// Biblioteca o carpeta de SharePoint (solo para la exportación a PDF).
import { graph, graphTodo, driveId } from '../services/graph'
import { obtenerToken } from '../auth/msal'

// Graph acepta subida simple (PUT /content) hasta 250 MB; más grande, sesión de carga por bloques
const LIMITE_SIMPLE = 250 * 1024 * 1024
const TAM_BLOQUE = 320 * 1024 * 32 // 10 MiB, múltiplo de 320 KiB

export interface ArchivoDrive { id: string; name: string; webUrl: string }

const rutaSegura = (partes: string[]) => partes.filter(Boolean).map(encodeURIComponent).join('/')

/** Dónde se guardan los archivos: una biblioteca (raíz) o una carpeta concreta. */
export interface Destino { driveId: string; carpetaId?: string; webUrl?: string }
const base = (d: Destino) => `/drives/${d.driveId}/${d.carpetaId ? `items/${d.carpetaId}` : 'root'}`

/** Destino = raíz de una biblioteca del sitio (vacío = la principal). */
export const destinoBiblioteca = async (nombre = ''): Promise<Destino> => ({ driveId: await driveId(nombre) })

/** Codifica un link para la API /shares de Graph ("u!" + base64url). */
function idCompartido(url: string) {
  const bytes = new TextEncoder().encode(url.trim())
  let bin = ''
  bytes.forEach((b) => { bin += String.fromCharCode(b) })
  return 'u!' + btoa(bin).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-')
}

/**
 * Destino = la carpeta de un link de SharePoint/OneDrive (de cualquier sitio).
 * Sirve el link de la barra del navegador o el de "Copiar vínculo".
 */
export async function destinoDesdeLink(url: string): Promise<Destino> {
  interface Item { id: string; webUrl: string; folder?: object; parentReference: { driveId: string } }
  let item: Item
  try {
    // 1) API /shares: funciona con links de "Copiar vínculo" y la mayoría de direcciones
    item = await graph<Item>(`/shares/${idCompartido(url)}/driveItem?$select=id,name,webUrl,folder,parentReference`)
  } catch {
    // 2) Respaldo: se ubica el sitio, la biblioteca y la ruta a partir de la dirección
    item = await itemPorRuta(url)
  }
  if (!item.folder) throw new Error(`El link no es de una carpeta: ${url}`)
  return { driveId: item.parentReference.driveId, carpetaId: item.id, webUrl: item.webUrl }
}

const decodificar = (t: string) => { try { return decodeURIComponent(t) } catch { return t } }
const NOMBRES_BIBLIOTECA_PRINCIPAL = ['shared documents', 'documentos compartidos', 'documentos', 'documents']

/** https://host/sites/Sitio/Biblioteca/Carpeta/Sub  ->  driveItem de la carpeta. */
async function itemPorRuta(link: string) {
  const u = new URL(link.trim())
  const partes = decodificar(u.pathname).split('/').filter(Boolean)
  const esSitio = partes[0] === 'sites' || partes[0] === 'teams'
  const rutaSitio = esSitio ? `/${partes[0]}/${partes[1]}` : ''
  const resto = esSitio ? partes.slice(2) : partes
  const sitioId = (await graph<{ id: string }>(rutaSitio ? `/sites/${u.hostname}:${rutaSitio}` : `/sites/${u.hostname}`)).id
  const drives = await graphTodo<{ id: string; name: string; webUrl: string }>(`/sites/${sitioId}/drives?$select=id,name,webUrl`)

  // Biblioteca cuya dirección coincide con el inicio de la ruta
  let drive = drives.find((d) => {
    const seg = decodificar(new URL(d.webUrl).pathname).split('/').filter(Boolean).slice(esSitio ? 2 : 0)
    return seg.length && seg.every((x, i) => resto[i]?.toLowerCase() === x.toLowerCase())
  })
  let saltar = drive ? decodificar(new URL(drive.webUrl).pathname).split('/').filter(Boolean).slice(esSitio ? 2 : 0).length : 1
  // "Documentos compartidos" / "Shared Documents" = biblioteca principal aunque el idioma no coincida
  if (!drive && NOMBRES_BIBLIOTECA_PRINCIPAL.includes((resto[0] || '').toLowerCase())) {
    const principal = await graph<{ id: string }>(`/sites/${sitioId}/drive?$select=id`)
    drive = drives.find((d) => d.id === principal.id)
    saltar = 1
  }
  if (!drive) throw new Error(`No encontré la biblioteca de: ${link}`)
  const ruta = resto.slice(saltar).map(encodeURIComponent).join('/')
  return graph<{ id: string; webUrl: string; folder?: object; parentReference: { driveId: string } }>(
    ruta ? `/drives/${drive.id}/root:/${ruta}?$select=id,name,webUrl,folder,parentReference` : `/drives/${drive.id}/root?$select=id,name,webUrl,folder,parentReference`
  )
}

/** Sube (o reemplaza) un archivo en <destino>/<carpeta>/<nombre>. Crea las carpetas. */
export async function subirArchivo(blob: Blob, destino: Destino, carpeta: string[], nombre: string): Promise<ArchivoDrive> {
  const ruta = rutaSegura([...carpeta, nombre])
  if (blob.size <= LIMITE_SIMPLE) {
    return graph<ArchivoDrive>(`${base(destino)}:/${ruta}:/content?@microsoft.graph.conflictBehavior=replace`, {
      method: 'PUT', body: blob, headers: { 'Content-Type': blob.type || 'application/octet-stream' }
    })
  }
  const sesion = await graph<{ uploadUrl: string }>(`${base(destino)}:/${ruta}:/createUploadSession`, {
    method: 'POST', body: { item: { '@microsoft.graph.conflictBehavior': 'replace' } }
  })
  return subirPorBloques(sesion.uploadUrl, blob)
}

/** Carga por bloques a una URL de sesión (ya autenticada: no lleva token). */
export async function subirPorBloques<T = ArchivoDrive>(uploadUrl: string, blob: Blob, bloque = TAM_BLOQUE, extra: Record<string, string> = {}): Promise<T> {
  let inicio = 0
  let resultado: T | null = null
  while (inicio < blob.size) {
    const fin = Math.min(inicio + bloque, blob.size)
    // La URL de sesión normalmente ya viene autenticada (SharePoint/Outlook) y NO lleva token.
    // Si apunta a graph.microsoft.com, sí lo necesita (si no, Graph responde "Access token is empty").
    const auth: Record<string, string> = new URL(uploadUrl).hostname === 'graph.microsoft.com' ? { Authorization: `Bearer ${await obtenerToken()}` } : {}
    const res = await fetch(uploadUrl, { method: 'PUT', headers: { ...extra, ...auth, 'Content-Range': `bytes ${inicio}-${fin - 1}/${blob.size}` }, body: blob.slice(inicio, fin) })
    if (!res.ok) {
      let detalle = ''
      try { detalle = (await res.json())?.error?.message || '' } catch { /* sin cuerpo */ }
      throw new Error(`Error al subir el archivo (${res.status})${detalle ? ': ' + detalle : ''}`)
    }
    if (res.status === 200 || res.status === 201) {
      const txt = await res.text()
      resultado = (txt ? JSON.parse(txt) : null) as T
    }
    inicio = fin
  }
  return resultado as T
}

/** Convierte a PDF con el servicio de Microsoft (pptx, docx, xlsx…). */
export async function convertirAPdf(destino: Destino, itemId: string): Promise<Blob> {
  const res = await graph<Response>(`/drives/${destino.driveId}/items/${itemId}/content?format=pdf`, { raw: true })
  return res.blob()
}

/** Busca <destino>/<carpeta>/<nombre>. Devuelve null si no existe. */
export async function buscarArchivo(destino: Destino, carpeta: string[], nombre: string): Promise<ArchivoDrive | null> {
  try {
    return await graph<ArchivoDrive>(`${base(destino)}:/${rutaSegura([...carpeta, nombre])}?$select=id,name,webUrl`)
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null
    throw e
  }
}

export async function descargarArchivo(destino: Destino, itemId: string): Promise<Blob> {
  const res = await graph<Response>(`/drives/${destino.driveId}/items/${itemId}/content`, { raw: true })
  return res.blob()
}

export async function borrarArchivo(destino: Destino, itemId: string) {
  await graph(`/drives/${destino.driveId}/items/${itemId}`, { method: 'DELETE' })
}
