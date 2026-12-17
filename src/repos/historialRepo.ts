import config from '../config.js'
import { graph, graphTodo, rutaLista, columnasLista } from '../services/graph'
import { valor, nombrePersona, escribirPersona, asegurarTitulo, normSegmento, segmentoParaColumna } from './comun'
import { haceDias } from '../utils/fechas'
import type { Movimiento, Usuario } from './modelos'

const L = config.listas.historial
const C = L.campos as Record<string, string>

export interface NuevoMovimiento {
  accion: string
  reporteId?: number
  segmento: string
  proyecto?: string
  avance?: number
  estatus?: string
  responsable?: Usuario | null
  gerente?: Usuario | null
  comentarios?: string
}

/** Registra un movimiento. HISTORIAL debe tener permiso "solo agregar" (ver README). */
export async function registrarHistorial(m: NuevoMovimiento) {
  const cols = await columnasLista(L.nombre)
  const campos: Record<string, unknown> = {}
  if (C.segmento) campos[C.segmento] = segmentoParaColumna(cols, C.segmento, m.segmento)
  if (C.nombreProyecto) campos[C.nombreProyecto] = m.proyecto ?? ''
  if (C.avance && m.avance !== undefined && m.avance !== null) campos[C.avance] = Number(m.avance)
  if (C.estatus && m.estatus) campos[C.estatus] = m.estatus
  if (C.comentarios && m.comentarios) campos[C.comentarios] = m.comentarios
  if (C.accion) campos[C.accion] = m.accion
  if (C.reporteId && m.reporteId) campos[C.reporteId] = Number(m.reporteId)
  escribirPersona(campos, cols, C.responsable, m.responsable ?? null)
  escribirPersona(campos, cols, C.gerente, m.gerente ?? null)
  asegurarTitulo(campos, cols, `${m.segmento} ${m.accion}`)
  await graph(`${await rutaLista(L.nombre)}/items`, { method: 'POST', body: { fields: campos } })
}

interface Item { id: string; fields: Record<string, unknown>; createdDateTime: string; createdBy?: { user?: { displayName?: string } } }

const mapear = (i: Item): Movimiento => ({
  id: Number(i.id),
  fecha: i.createdDateTime,
  usuario: i.createdBy?.user?.displayName || '',
  segmento: normSegmento(valor(i.fields, C.segmento)),
  proyecto: valor(i.fields, C.nombreProyecto),
  avance: valor(i.fields, C.avance),
  estatus: valor(i.fields, C.estatus).toUpperCase(),
  responsable: nombrePersona(i.fields, C.responsable),
  gerente: nombrePersona(i.fields, C.gerente),
  comentarios: valor(i.fields, C.comentarios),
  accion: valor(i.fields, C.accion),
  reporteId: valor(i.fields, C.reporteId)
})

/** Historial de los últimos N días (más reciente primero). */
export async function listarHistorial(dias = 30): Promise<Movimiento[]> {
  const ruta = await rutaLista(L.nombre)
  const desde = haceDias(dias)
  let items: Item[]
  try {
    items = await graphTodo<Item>(`${ruta}/items?expand=fields&$top=500&$filter=${encodeURIComponent(`fields/Created ge '${desde}'`)}`)
  } catch {
    items = (await graphTodo<Item>(`${ruta}/items?expand=fields&$top=500`)).filter((i) => i.createdDateTime >= desde)
  }
  return items.map(mapear).sort((a, b) => b.fecha.localeCompare(a.fecha))
}
