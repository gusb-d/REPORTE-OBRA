// "Datos adjuntos" de REPORTE_SEMANAL (donde también los guardaba Power Apps).
// Cada envío agrega un adjunto nuevo; los anteriores se conservan como evidencia.
import config from '../config.js'
import { sp, literal, rutaListaSP } from '../services/sharepoint'
import { sitio } from '../utils/sitio'
import { sinEspeciales } from '../utils/fechas'
import type { Adjunto } from './modelos'

const LISTA = () => rutaListaSP(config.listas.reportes.nombre)
export const TAM_MAXIMO = 100 * 1024 * 1024 // 100 MB

/** Adjuntos de un reporte, el más reciente primero. */
export async function listarAdjuntos(itemId: number): Promise<Adjunto[]> {
  const r = await sp<{ value: { FileName: string; ServerRelativeUrl: string }[] }>(`${LISTA()}/items(${itemId})/AttachmentFiles`)
  return (r?.value || []).map((a) => ({ nombre: a.FileName, url: a.ServerRelativeUrl })).sort((a, b) => b.nombre.localeCompare(a.nombre))
}

/** Agrega el archivo como adjunto con prefijo de fecha (nunca se repite el nombre). */
export async function agregarAdjunto(itemId: number, archivo: File, prefijo: string): Promise<string> {
  if (archivo.size > TAM_MAXIMO) throw new Error('El archivo supera los 100 MB.')
  const nombre = `${sinEspeciales(prefijo)}_${sinEspeciales(archivo.name)}`
  await sp(`${LISTA()}/items(${itemId})/AttachmentFiles/add(FileName='${literal(nombre)}')`, { method: 'POST', body: await archivo.arrayBuffer() })
  return nombre
}

export const obtenerAdjunto = (itemId: number, nombre: string) =>
  sp<Blob>(`${LISTA()}/items(${itemId})/AttachmentFiles('${literal(nombre)}')/$value`, { como: 'blob' })

export async function descargarAdjunto(itemId: number, nombre: string) {
  guardarBlob(await obtenerAdjunto(itemId, nombre), nombre)
}

export function guardarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/** Office Online. 'embedview' = incrustado; 'view' = pestaña nueva. */
export const urlOffice = (a: Adjunto, accion: 'embedview' | 'view' = 'embedview') =>
  `${sitio().url}/_layouts/15/WopiFrame.aspx?sourcedoc=${encodeURIComponent(a.url)}&action=${accion}`

/** Abre el archivo en PowerPoint de escritorio (editor offline). */
export const urlPowerPointEscritorio = (a: Adjunto) =>
  `ms-powerpoint:ofe|u|https://${sitio().hostname}${encodeURI(a.url)}`
