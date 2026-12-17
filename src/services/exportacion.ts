// Reporte revisado (aprobado o finalizado) -> PDF en SharePoint.
// Se puede exportar cada semana, las veces que se necesite.
import config from '../config.js'
import { permisos, sesionActual } from './sesion'
import { log } from './log'
import { listarAdjuntos, obtenerAdjunto } from '../repos/adjuntosRepo'
import { subirArchivo, convertirAPdf, borrarArchivo, destinoBiblioteca, destinoDesdeLink, type ArchivoDrive, type Destino } from '../repos/archivosRepo'
import { registrarHistorial } from '../repos/historialRepo'
import { obtenerPorSegmento } from '../repos/proyectosRepo'
import { usuarioPorId } from '../repos/usuariosRepo'
import { sinEspeciales } from '../utils/fechas'
import type { Proyecto, Reporte } from '../repos/modelos'
import { esExportable, EXPORTABLES } from '../utils/estatus'
import { pdfEnAlmacen, almacenarReporte, describirRuta, nombreBase } from './almacenamiento'

// Se leen en cada uso: el panel de Configuración puede cambiarlos sin recargar.
const EXP = () => config.exportacion || {}
const BIBLIOTECA = () => EXP().biblioteca || ''
const CARPETA = () => sinEspeciales(EXP().carpeta || 'Reportes_Clientes')
const LINK = () => (EXP().urlCarpeta || '').trim()

let _destino: Promise<Destino> | null = null
/** Olvida el destino resuelto (después de cambiar la configuración). */
export const olvidarDestinoPdf = () => { _destino = null }
/**
 * Dónde se guardan los PDF:
 *  - si config.exportacion.urlCarpeta tiene un link -> esa carpeta (de cualquier sitio)
 *  - si no -> <biblioteca>/<carpeta> del sitio configurado
 */
export function destinoPdf(): Promise<Destino> {
  if (!_destino) {
    _destino = (LINK() ? destinoDesdeLink(LINK()) : destinoBiblioteca(BIBLIOTECA())).catch((e) => { _destino = null; throw e })
  }
  return _destino
}
/** Subcarpetas dentro del destino: con link solo <segmento>; sin link <carpeta>/<segmento>. */
const subcarpetas = (segmento: string) => (LINK() ? [sinEspeciales(segmento)] : [CARPETA(), sinEspeciales(segmento)])
export const descripcionDestino = () =>
  pdfEnAlmacen()
    ? `${decodeURIComponent(String(config.almacenamiento?.urlRaiz || '')).split('/').pop()}/<AÑO>/<CLIENTE>/<SEGMENTO_PROYECTO>/<RESPONSABLE>/`
    : LINK() ? `${LINK()} /<segmento>/` : `${BIBLIOTECA() || 'Documentos'}/${CARPETA()}/<segmento>/`

export interface PdfExportado { pdf: ArchivoDrive; blob: Blob; nombre: string }

/** Administrador y Aprobador: cualquier proyecto. Usuario y Gerente: solo los suyos. */
export function puedeExportar(reporte: Reporte, proyecto: Proyecto | null) {
  const s = sesionActual()
  const p = permisos(s)
  if (!p.exportar || !esExportable(reporte.estatus)) return false
  if (p.verTodosLosReportes) return true
  const id = s.usuario?.id
  return !!proyecto && ((s.roles.usuario && proyecto.residenteId === id) || (s.roles.gerente && proyecto.gerenteId === id))
}

/**
 * 1) toma el .pptx más reciente del reporte  2) lo sube temporalmente a la biblioteca
 * 3) Microsoft lo convierte a PDF  4) guarda el PDF en <carpeta>/<segmento>/  5) borra el temporal
 */
export async function exportarPdf(reporte: Reporte, alAvanzar: (paso: string) => void = () => {}): Promise<PdfExportado> {
  if (!esExportable(reporte.estatus)) throw new Error(`Solo se exportan reportes revisados (${EXPORTABLES.join(' o ')}).`)
  const proyecto = await obtenerPorSegmento(reporte.segmento)
  if (!puedeExportar(reporte, proyecto)) throw new Error('No tienes permiso para exportar este reporte.')

  // Con almacenamiento activo: el .pptx se guarda en su carpeta ordenada y el PDF queda junto a él
  if (pdfEnAlmacen()) {
    alAvanzar('Guardando reporte en almacenamiento…')
    const alm = await almacenarReporte(reporte, { registrar: false })
    alAvanzar('Convirtiendo a PDF…')
    const blob = new Blob([await convertirAPdf(alm.destino, alm.pptx.id)], { type: 'application/pdf' })
    alAvanzar('Guardando PDF…')
    const nombre = `${nombreBase(reporte)}.pdf`
    const pdf = await subirArchivo(blob, alm.destino, alm.carpetas, nombre)
    await registrarHistorial({ accion: 'EXPORTADO_PDF', reporteId: reporte.id, segmento: reporte.segmento, proyecto: proyecto?.proyecto, avance: reporte.avance, estatus: reporte.estatus, responsable: usuarioPorId(proyecto?.residenteId), gerente: usuarioPorId(proyecto?.gerenteId), comentarios: `${describirRuta(reporte, proyecto)} | ${pdf.webUrl}` })
    log.info('reporte.exportado_pdf', { reporteId: reporte.id, segmento: reporte.segmento, pdf: pdf.webUrl })
    return { pdf, blob, nombre }
  }

  alAvanzar('Leyendo archivo del reporte…')
  const [adj] = await listarAdjuntos(reporte.id)
  if (!adj) throw new Error('El reporte no tiene archivo adjunto.')
  const pptx = await obtenerAdjunto(reporte.id, adj.nombre)

  const destino = await destinoPdf()
  const carpeta = subcarpetas(reporte.segmento)
  const base = nombreBase(reporte)

  alAvanzar('Convirtiendo a PDF…')
  const tmp = await subirArchivo(pptx, destino, carpeta, `_tmp_${base}.pptx`)
  let pdfBlob: Blob
  try {
    pdfBlob = await convertirAPdf(destino, tmp.id)
  } finally {
    await borrarArchivo(destino, tmp.id).catch(() => {})
  }
  const blob = new Blob([pdfBlob], { type: 'application/pdf' })

  alAvanzar('Guardando PDF en SharePoint…')
  const nombre = `${base}.pdf`
  const pdf = await subirArchivo(blob, destino, carpeta, nombre)

  const p = proyecto
  await registrarHistorial({ accion: 'EXPORTADO_PDF', reporteId: reporte.id, segmento: reporte.segmento, proyecto: p?.proyecto, avance: reporte.avance, estatus: reporte.estatus, responsable: usuarioPorId(p?.residenteId), gerente: usuarioPorId(p?.gerenteId), comentarios: pdf.webUrl })
  log.info('reporte.exportado_pdf', { reporteId: reporte.id, segmento: reporte.segmento, pdf: pdf.webUrl })
  return { pdf, blob, nombre }
}
