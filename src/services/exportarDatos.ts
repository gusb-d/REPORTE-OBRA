// Exportación de REPORTE SEMANAL a CSV y a Excel (con los colores de la app).
// Se usa en la pantalla del Analista financiero. Solo lectura: no modifica nada.
import { permisos, sesionActual } from './sesion'
import { log } from './log'
import { guardarBlob } from '../repos/adjuntosRepo'
import { colorEstatus } from '../utils/estatus'
import { partesEnZona, sello } from '../utils/fechas'
import type { Proyecto, Reporte } from '../repos/modelos'

/** Un renglón listo para mostrar y exportar. */
export interface FilaReporte {
  id: number
  semana: string
  segmento: string
  proyecto: string
  cliente: string
  avance: number
  estatus: string
  fechaInicio: string | null
  fechaFinal: string | null
  responsable: string
  gerente: string
  comentarios: string
  adjuntos: boolean
  creado: string
  creadoPor: string
  modificado: string
}

export function armarFilas(reportes: Reporte[], buscarProyecto: (segmento: string) => Proyecto | null): FilaReporte[] {
  return reportes.map((r) => {
    const p = buscarProyecto(r.segmento)
    return {
      id: r.id, semana: r.semana, segmento: r.segmento, proyecto: p?.proyecto || '', cliente: p?.razonSocial || '',
      avance: r.avance, estatus: r.estatus, fechaInicio: r.fechaInicio, fechaFinal: r.fechaFinal,
      responsable: r.responsable, gerente: r.gerente, comentarios: r.comentarios, adjuntos: r.tieneAdjuntos,
      creado: r.creado, creadoPor: r.creadoPor, modificado: r.modificado
    }
  })
}

// ---------- Columnas (mismo orden en CSV y Excel) ----------
type Tipo = 'texto' | 'numero' | 'porcentaje' | 'fecha' | 'fechaHora' | 'sino'
interface Columna { titulo: string; ancho: number; tipo: Tipo; valor: (f: FilaReporte) => unknown }

const COLUMNAS: Columna[] = [
  { titulo: 'ID', ancho: 8, tipo: 'numero', valor: (f) => f.id },
  { titulo: 'Semana', ancho: 11, tipo: 'texto', valor: (f) => f.semana },
  { titulo: 'Segmento', ancho: 11, tipo: 'texto', valor: (f) => f.segmento },
  { titulo: 'Proyecto', ancho: 38, tipo: 'texto', valor: (f) => f.proyecto },
  { titulo: 'Cliente', ancho: 34, tipo: 'texto', valor: (f) => f.cliente },
  { titulo: 'Avance', ancho: 10, tipo: 'porcentaje', valor: (f) => f.avance },
  { titulo: 'Estatus', ancho: 13, tipo: 'texto', valor: (f) => f.estatus },
  { titulo: 'Fecha inicio', ancho: 13, tipo: 'fecha', valor: (f) => f.fechaInicio },
  { titulo: 'Fecha final', ancho: 13, tipo: 'fecha', valor: (f) => f.fechaFinal },
  { titulo: 'Responsable de obra', ancho: 30, tipo: 'texto', valor: (f) => f.responsable },
  { titulo: 'Gerente', ancho: 28, tipo: 'texto', valor: (f) => f.gerente },
  { titulo: 'Comentarios', ancho: 40, tipo: 'texto', valor: (f) => f.comentarios },
  { titulo: 'Archivo adjunto', ancho: 10, tipo: 'sino', valor: (f) => f.adjuntos },
  { titulo: 'Creado', ancho: 17, tipo: 'fechaHora', valor: (f) => f.creado },
  { titulo: 'Creado por', ancho: 26, tipo: 'texto', valor: (f) => f.creadoPor },
  { titulo: 'Modificado', ancho: 17, tipo: 'fechaHora', valor: (f) => f.modificado }
]

// ---------- Colores de la app ----------
const COLOR = {
  primario: 'FFA8261F', // rojo de la marca
  oscuro: 'FF141414', // menú
  blanco: 'FFFFFFFF',
  gris: 'FF6B6B6B',
  zebra: 'FFF7F7F7',
  borde: 'FFE6E6E6'
}
// Colores de las etiquetas de estatus (mismos que en pantalla)
const ESTATUS_COLOR: Record<string, { fondo: string; texto: string }> = {
  warning: { fondo: 'FFFFC409', texto: 'FF000000' },
  success: { fondo: 'FF2E7D32', texto: 'FFFFFFFF' },
  danger: { fondo: 'FFC5000F', texto: 'FFFFFFFF' },
  tertiary: { fondo: 'FF6030FF', texto: 'FFFFFFFF' },
  medium: { fondo: 'FF92949C', texto: 'FFFFFFFF' },
  light: { fondo: 'FFF4F5F8', texto: 'FF000000' }
}

/** Fecha ISO -> Date con el día local de México (para que Excel no recorra el día). */
function fechaLocal(iso: string | null, conHora: boolean): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const { y, m, d: dia } = partesEnZona(d)
  if (!conHora) return new Date(Date.UTC(y, m - 1, dia))
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).split(':')
  return new Date(Date.UTC(y, m - 1, dia, Number(hm[0]), Number(hm[1])))
}

const texto2 = (n: number) => String(n).padStart(2, '0')
function textoFecha(iso: string | null, conHora: boolean) {
  const d = fechaLocal(iso, conHora)
  if (!d) return ''
  const base = `${d.getUTCFullYear()}-${texto2(d.getUTCMonth() + 1)}-${texto2(d.getUTCDate())}`
  return conHora ? `${base} ${texto2(d.getUTCHours())}:${texto2(d.getUTCMinutes())}` : base
}

function exigirPermiso() {
  if (!permisos().verAnalisis) throw new Error('No tienes permiso para exportar.')
}

export const nombreArchivo = (alcance: string, ext: 'csv' | 'xlsx') =>
  `Reportes_${alcance.replace(/[^A-Za-z0-9_-]+/g, '_')}_${sello()}.${ext}`

// ======================= CSV =======================
/** CSV con BOM UTF-8 (Excel respeta los acentos) y comillas donde haga falta. */
export function exportarCsv(filas: FilaReporte[], alcance: string) {
  exigirPermiso()
  const celda = (v: unknown) => {
    const t = v === null || v === undefined ? '' : String(v)
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  const valorCsv = (c: Columna, f: FilaReporte) => {
    const v = c.valor(f)
    if (c.tipo === 'fecha') return textoFecha(v as string | null, false)
    if (c.tipo === 'fechaHora') return textoFecha(v as string | null, true)
    if (c.tipo === 'sino') return v ? 'SI' : 'NO'
    return v
  }
  const lineas = [COLUMNAS.map((c) => celda(c.titulo)).join(','), ...filas.map((f) => COLUMNAS.map((c) => celda(valorCsv(c, f))).join(','))]
  const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  guardarBlob(blob, nombreArchivo(alcance, 'csv'))
  log.info('analisis.exportado_csv', { alcance, filas: filas.length })
}

// ======================= Excel =======================
/** Excel con encabezado de la marca, filas alternadas, estatus de color, filtros y hoja de resumen. */
export async function exportarExcel(filas: FilaReporte[], alcance: string, tituloAlcance: string) {
  exigirPermiso()
  // La librería se carga solo cuando se usa (no pesa en el arranque de la app)
  const ExcelJS = (await import('exceljs')).default
  const libro = new ExcelJS.Workbook()
  libro.creator = sesionActual().nombre || 'Reportes de Obra'
  libro.created = new Date()

  const borde = { style: 'thin' as const, color: { argb: COLOR.borde } }
  const bordes = { top: borde, left: borde, bottom: borde, right: borde }
  const ultimaCol = COLUMNAS.length

  // ---------- Hoja 1: reportes ----------
  const hoja = libro.addWorksheet('Reportes', {
    views: [{ state: 'frozen', ySplit: 4 }],
    // Al imprimir: horizontal y a lo ancho de una hoja, repitiendo el encabezado
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4', margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } }
  })
  hoja.columns = COLUMNAS.map((c) => ({ width: c.ancho }))

  // Título (barra oscura del menú)
  hoja.mergeCells(1, 1, 1, ultimaCol)
  const titulo = hoja.getCell(1, 1)
  titulo.value = 'REPORTES DE OBRA · Reporte semanal'
  titulo.font = { name: 'Segoe UI', size: 14, bold: true, color: { argb: COLOR.blanco } }
  titulo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.oscuro } }
  titulo.alignment = { vertical: 'middle', indent: 1 }
  hoja.getRow(1).height = 28

  // Subtítulo
  hoja.mergeCells(2, 1, 2, ultimaCol)
  const sub = hoja.getCell(2, 1)
  sub.value = `${tituloAlcance} · ${filas.length} reporte(s) · Generado ${textoFecha(new Date().toISOString(), true)} por ${sesionActual().nombre}`
  sub.font = { name: 'Segoe UI', size: 10, italic: true, color: { argb: COLOR.gris } }
  sub.alignment = { indent: 1 }

  // Encabezados (rojo de la marca)
  const enc = hoja.getRow(4)
  COLUMNAS.forEach((c, i) => {
    const cel = enc.getCell(i + 1)
    cel.value = c.titulo.toUpperCase()
    cel.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: COLOR.blanco } }
    cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.primario } }
    cel.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    cel.border = bordes
  })
  enc.height = 30

  // Datos
  filas.forEach((f, n) => {
    const fila = hoja.getRow(5 + n)
    COLUMNAS.forEach((c, i) => {
      const cel = fila.getCell(i + 1)
      const v = c.valor(f)
      switch (c.tipo) {
        case 'porcentaje': cel.value = Number(v) / 100; cel.numFmt = '0%'; cel.alignment = { horizontal: 'center' }; break
        case 'fecha': cel.value = fechaLocal(v as string | null, false); cel.numFmt = 'dd/mm/yyyy'; cel.alignment = { horizontal: 'center' }; break
        case 'fechaHora': cel.value = fechaLocal(v as string | null, true); cel.numFmt = 'dd/mm/yyyy hh:mm'; cel.alignment = { horizontal: 'center' }; break
        case 'sino': cel.value = v ? 'SI' : 'NO'; cel.alignment = { horizontal: 'center' }; break
        case 'numero': cel.value = Number(v); cel.alignment = { horizontal: 'center' }; break
        default: cel.value = (v as string) || ''; cel.alignment = { vertical: 'top', wrapText: c.titulo === 'Comentarios' }
      }
      cel.font = { name: 'Segoe UI', size: 10 }
      cel.border = bordes
      if (n % 2 === 1) cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.zebra } }
    })
    // Estatus con el mismo color que en la app
    const colEst = COLUMNAS.findIndex((c) => c.titulo === 'Estatus') + 1
    const est = ESTATUS_COLOR[colorEstatus(f.estatus)] || ESTATUS_COLOR.medium
    const celEst = fila.getCell(colEst)
    celEst.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: est.fondo } }
    celEst.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: est.texto } }
    celEst.alignment = { horizontal: 'center' }
  })
  hoja.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + Math.max(filas.length, 1), column: ultimaCol } }

  // ---------- Hoja 2: resumen ----------
  const res = libro.addWorksheet('Resumen')
  res.columns = [{ width: 28 }, { width: 14 }, { width: 18 }]
  res.mergeCells('A1:C1')
  const t2 = res.getCell('A1')
  t2.value = `Resumen · ${tituloAlcance}`
  t2.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: COLOR.blanco } }
  t2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.oscuro } }
  t2.alignment = { vertical: 'middle', indent: 1 }
  res.getRow(1).height = 26

  const encRes = res.getRow(3)
  ;['ESTATUS', 'REPORTES', 'AVANCE PROMEDIO'].forEach((t, i) => {
    const c = encRes.getCell(i + 1)
    c.value = t
    c.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: COLOR.blanco } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.primario } }
    c.alignment = { horizontal: 'center' }
    c.border = bordes
  })
  const grupos = new Map<string, FilaReporte[]>()
  filas.forEach((f) => grupos.set(f.estatus || 'SIN ESTATUS', [...(grupos.get(f.estatus || 'SIN ESTATUS') || []), f]))
  let r = 4
  for (const [estatus, lista] of grupos) {
    const fila = res.getRow(r++)
    const est = ESTATUS_COLOR[colorEstatus(estatus)] || ESTATUS_COLOR.medium
    fila.getCell(1).value = estatus
    fila.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: est.fondo } }
    fila.getCell(1).font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: est.texto } }
    fila.getCell(2).value = lista.length
    fila.getCell(3).value = lista.reduce((s, f) => s + f.avance, 0) / lista.length / 100
    fila.getCell(3).numFmt = '0%'
    for (let i = 1; i <= 3; i++) { fila.getCell(i).border = bordes; if (i > 1) fila.getCell(i).alignment = { horizontal: 'center' } }
  }
  const total = res.getRow(r)
  total.getCell(1).value = 'TOTAL'
  total.getCell(2).value = filas.length
  total.getCell(3).value = filas.length ? filas.reduce((s, f) => s + f.avance, 0) / filas.length / 100 : 0
  total.getCell(3).numFmt = '0%'
  for (let i = 1; i <= 3; i++) {
    const c = total.getCell(i)
    c.font = { name: 'Segoe UI', size: 10, bold: true }
    c.border = { ...bordes, top: { style: 'medium', color: { argb: COLOR.primario } } }
    if (i > 1) c.alignment = { horizontal: 'center' }
  }

  const buffer = await libro.xlsx.writeBuffer()
  guardarBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nombreArchivo(alcance, 'xlsx'))
  log.info('analisis.exportado_excel', { alcance, filas: filas.length })
}
