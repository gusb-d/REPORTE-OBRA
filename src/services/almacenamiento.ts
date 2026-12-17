// Almacenamiento ordenado de reportes en SharePoint:
//   <raíz>/<AÑO>/<CLIENTE>/<SEGMENTO_PROYECTO>/<RESPONSABLE>/Reporte_<segmento>_<semana>.pptx|.pdf
// La raíz es config.almacenamiento.urlRaiz (p. ej. .../Documentos compartidos/05.APP_STORAGE).
import config from '../config.js'
import { permisos } from './sesion'
import { log } from './log'
import { listarAdjuntos, obtenerAdjunto } from '../repos/adjuntosRepo'
import { subirArchivo, destinoDesdeLink, type ArchivoDrive, type Destino } from '../repos/archivosRepo'
import { registrarHistorial } from '../repos/historialRepo'
import { obtenerPorSegmento } from '../repos/proyectosRepo'
import { usuarioPorId } from '../repos/usuariosRepo'
import { sinEspeciales, partesEnZona, semanaISO } from '../utils/fechas'
import { esExportable, EXPORTABLES } from '../utils/estatus'
import type { Proyecto, Reporte } from '../repos/modelos'

// Se lee en cada uso: el panel de Configuración puede cambiarlo sin recargar.
const ALM = () => config.almacenamiento || {}
export const almacenActivo = () => !!(ALM().activo && ALM().urlRaiz)
export const guardarAlAprobar = () => almacenActivo() && ALM().guardarAlAprobar !== false
export const pdfEnAlmacen = () => almacenActivo() && ALM().pdfEnAlmacen !== false

let _raiz: Promise<Destino> | null = null
/** Olvida la carpeta raíz resuelta (después de cambiar la configuración). */
export const olvidarRaizAlmacen = () => { _raiz = null }
/** Carpeta raíz (se resuelve una vez y se recuerda). */
export function raizAlmacen(): Promise<Destino> {
  if (!almacenActivo()) return Promise.reject(new Error('El almacenamiento no está activo en config.js.'))
  if (!_raiz) _raiz = destinoDesdeLink(String(ALM().urlRaiz)).catch((e) => { _raiz = null; throw e })
  return _raiz
}

/** Nombre de carpeta válido: sin acentos ni especiales, sin punto final, máx. 80 caracteres. */
const carpeta = (texto: unknown, siVacio: string) =>
  sinEspeciales(String(texto ?? '')).slice(0, 80).replace(/[._-]+$/, '') || siVacio

/** [AÑO, CLIENTE, SEGMENTO_PROYECTO, RESPONSABLE] para un reporte. */
export function rutaAlmacen(reporte: Reporte, proyecto: Proyecto | null): string[] {
  const anio = /^\d{4}/.test(reporte.semana) ? reporte.semana.slice(0, 4) : String(partesEnZona(reporte.creado || new Date()).y)
  return [
    anio,
    carpeta(proyecto?.razonSocial, 'SIN_CLIENTE'),
    carpeta(`${reporte.segmento}_${proyecto?.proyecto || ''}`, `SEGMENTO_${carpeta(reporte.segmento, 'SIN')}`),
    carpeta(reporte.responsable || proyecto?.residente, 'SIN_RESPONSABLE') // quien era responsable esa semana
  ]
}

// Reportes viejos (Power Apps) no tienen SEMANA: se usa la semana de su fecha de creación
export const nombreBase = (r: Reporte) => sinEspeciales(`Reporte_${r.segmento}_${r.semana || semanaISO(r.creado || new Date())}`)

/** Texto para mostrar en pantalla: 05.APP_STORAGE/2026/CLIENTE/584_PROYECTO/RESPONSABLE */
export function describirRuta(reporte: Reporte, proyecto: Proyecto | null) {
  const raiz = decodeURIComponent(String(ALM().urlRaiz || '')).split('/').filter(Boolean).pop() || ''
  return [raiz, ...rutaAlmacen(reporte, proyecto)].join('/')
}

export interface Almacenado { pptx: ArchivoDrive; destino: Destino; carpetas: string[]; proyecto: Proyecto | null }

/**
 * Copia el .pptx más reciente del reporte a su carpeta ordenada.
 * Se reemplaza si ya existía (un archivo por semana).
 */
export async function almacenarReporte(reporte: Reporte, { registrar = true } = {}): Promise<Almacenado> {
  if (!esExportable(reporte.estatus)) throw new Error(`Solo se guardan reportes revisados (${EXPORTABLES.join(' o ')}).`)
  const [adj] = await listarAdjuntos(reporte.id)
  if (!adj) throw new Error(`El reporte del segmento ${reporte.segmento} no tiene archivo adjunto.`)
  const [destino, proyecto, blob] = await Promise.all([raizAlmacen(), obtenerPorSegmento(reporte.segmento), obtenerAdjunto(reporte.id, adj.nombre)])
  const carpetas = rutaAlmacen(reporte, proyecto)
  const pptx = await subirArchivo(blob, destino, carpetas, `${nombreBase(reporte)}.pptx`)

  if (registrar) {
    await registrarHistorial({
      accion: 'ALMACENADO', reporteId: reporte.id, segmento: reporte.segmento, proyecto: proyecto?.proyecto, avance: reporte.avance,
      estatus: reporte.estatus, responsable: usuarioPorId(proyecto?.residenteId), gerente: usuarioPorId(proyecto?.gerenteId), comentarios: pptx.webUrl
    }).catch((e) => log.aviso('historial.almacenado_fallo', e))
  }
  log.info('reporte.almacenado', { reporteId: reporte.id, segmento: reporte.segmento, ruta: carpetas.join('/') })
  return { pptx, destino, carpetas, proyecto }
}

/** Guardado manual (botones): exige permiso. */
export async function guardarManual(reporte: Reporte) {
  if (!permisos().almacenar) throw new Error('No tienes permiso para guardar en el almacenamiento.')
  return almacenarReporte(reporte)
}

/** Guarda varios reportes uno por uno. Devuelve cuántos se guardaron y los errores. */
export async function guardarVarios(reportes: Reporte[], alAvanzar: (hechos: number, total: number) => void = () => {}) {
  if (!permisos().almacenar) throw new Error('No tienes permiso para guardar en el almacenamiento.')
  const errores: string[] = []
  let hechos = 0
  for (const r of reportes) {
    try { await almacenarReporte(r) } catch (e) { errores.push(`${r.segmento} ${r.semana}: ${(e as Error).message}`) }
    alAvanzar(++hechos, reportes.length)
  }
  return { guardados: reportes.length - errores.length, errores }
}
