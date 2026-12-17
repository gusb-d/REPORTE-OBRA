import config from '../config.js'
import { graph, graphTodo, rutaLista, columnasLista } from '../services/graph'
import { valor, idPersona, nombrePersona, escribirPersona, asegurarTitulo, esVerdadero, normSegmento, segmentoParaColumna, filtroSegmento } from './comun'
import { haceDias } from '../utils/fechas'
import type { Reporte, Usuario } from './modelos'
import { normEstatus } from '../utils/estatus'

const L = config.listas.reportes
const C = L.campos as Record<string, string>
const E = config.valores.reporte
const V = config.valores as Record<string, unknown>
const SI = String(V.eliminadoSi || 'SI')
const NO = String(V.eliminadoNo || 'NO')

interface Item {
  id: string
  fields?: Record<string, unknown>
  createdDateTime?: string
  lastModifiedDateTime?: string
  createdBy?: { user?: { displayName?: string } }
  webUrl: string
}

function mapear(item: Item): Reporte {
  const f = item.fields || {}
  return {
    id: Number(item.id),
    segmento: normSegmento(valor(f, C.segmento)),
    avance: Number(valor(f, C.avance)) || 0,
    estatus: normEstatus(valor(f, C.estatus)),
    fechaInicio: (f[C.fechaInicio] as string) || null,
    fechaFinal: (f[C.fechaFinal] as string) || null,
    responsable: nombrePersona(f, C.responsable),
    responsableId: idPersona(f, C.responsable),
    gerente: nombrePersona(f, C.gerente),
    gerenteId: idPersona(f, C.gerente),
    semana: valor(f, C.semana),
    comentarios: valor(f, C.comentarios),
    eliminado: esVerdadero(f[C.eliminado]),
    tieneAdjuntos: esVerdadero(f.Attachments),
    creado: item.createdDateTime || String(f.Created || ''),
    modificado: item.lastModifiedDateTime || String(f.Modified || ''),
    creadoPor: item.createdBy?.user?.displayName || '',
    webUrl: item.webUrl
  }
}

async function consultar(filtroGraph: string, filtroLocal: (r: Reporte) => boolean): Promise<Reporte[]> {
  const ruta = await rutaLista(L.nombre)
  let items: Reporte[]
  try {
    items = (await graphTodo<Item>(`${ruta}/items?expand=fields&$top=500&$filter=${encodeURIComponent(filtroGraph)}`)).map(mapear)
  } catch {
    // Respaldo: trae todo y filtra en memoria
    items = (await graphTodo<Item>(`${ruta}/items?expand=fields&$top=500`)).map(mapear).filter(filtroLocal)
  }
  return items.filter((r) => !r.eliminado).sort((a, b) => b.creado.localeCompare(a.creado))
}

/** estatus = texto tal cual en config.js (se compara normalizado). */
export const listarPorEstatus = async (estatus: string) =>
  (await consultar(`fields/${C.estatus} eq '${estatus.replace(/'/g, "''")}'`, (r) => r.estatus === normEstatus(estatus))).filter((r) => r.estatus === normEstatus(estatus))

/** Toda la lista (sin eliminados), del más reciente al más antiguo. */
export async function listarTodos() {
  const ruta = await rutaLista(L.nombre)
  const items = (await graphTodo<Item>(`${ruta}/items?expand=fields&$top=500`)).map(mapear)
  return items.filter((r) => !r.eliminado).sort((a, b) => b.creado.localeCompare(a.creado))
}

export const listarPendientes = () => listarPorEstatus(E.pendiente)

/** Reportes de un proyecto (SEGMENTO es la llave). */
export async function listarPorSegmento(segmento: string) {
  const cols = await columnasLista(L.nombre)
  const s = normSegmento(segmento)
  return consultar(filtroSegmento(cols, C.segmento, s), (r) => r.segmento === s)
}

export const listarSemana = (semana: string) => consultar(`fields/${C.semana} eq '${semana}'`, (r) => r.semana === semana)

export function listarRecientes(dias = 60) {
  const desde = haceDias(dias)
  return consultar(`fields/Created ge '${desde}'`, (r) => r.creado >= desde)
}

export async function obtenerReporte(id: number) {
  return mapear(await graph<Item>(`${await rutaLista(L.nombre)}/items/${id}?expand=fields`))
}

export interface DatosReporte {
  segmento?: string
  avance?: number
  estatus?: string
  fechaInicio?: string | null
  fechaFinal?: string | null
  semana?: string
  comentarios?: string
  eliminado?: boolean
  responsable?: Usuario | null
  gerente?: Usuario | null
}

/** Objeto de la app -> columnas de SharePoint. */
async function aCampos(d: DatosReporte) {
  const cols = await columnasLista(L.nombre)
  const campos: Record<string, unknown> = {}
  const pon = (clave: string, v: unknown) => { if (C[clave] && v !== undefined) campos[C[clave]] = v }
  if (d.segmento !== undefined) campos[C.segmento] = segmentoParaColumna(cols, C.segmento, d.segmento)
  pon('avance', d.avance !== undefined ? Number(d.avance) : undefined)
  pon('estatus', d.estatus)
  pon('fechaInicio', d.fechaInicio)
  pon('fechaFinal', d.fechaFinal)
  pon('semana', d.semana)
  pon('comentarios', d.comentarios)
  pon('eliminado', d.eliminado === undefined ? undefined : d.eliminado ? SI : NO) // Opcion SI / NO
  if (d.responsable) escribirPersona(campos, cols, C.responsable, d.responsable)
  if (d.gerente) escribirPersona(campos, cols, C.gerente, d.gerente)
  return { campos, cols }
}

export async function crearReporte(d: DatosReporte) {
  const { campos, cols } = await aCampos(d)
  asegurarTitulo(campos, cols, `${d.segmento} ${d.semana}`)
  return mapear(await graph<Item>(`${await rutaLista(L.nombre)}/items`, { method: 'POST', body: { fields: campos } }))
}

export async function actualizarReporte(id: number, d: DatosReporte) {
  const { campos } = await aCampos(d)
  await graph(`${await rutaLista(L.nombre)}/items/${id}/fields`, { method: 'PATCH', body: campos })
}

/** Hora del servidor: reescribe SEMANA con el mismo valor y devuelve fecha y estatus actuales. */
export async function tocarReporte(id: number, semana: string) {
  const r = await graph<Record<string, unknown>>(`${await rutaLista(L.nombre)}/items/${id}/fields`, { method: 'PATCH', body: { [C.semana]: semana } })
  if (r?.Modified) return { modificado: String(r.Modified), estatus: normEstatus(r[C.estatus]) }
  const f = await obtenerReporte(id)
  return { modificado: f.modificado, estatus: f.estatus }
}

/** Solo para deshacer un envío incompleto (no es el borrado del usuario). */
export async function deshacerCreacion(id: number) {
  await graph(`${await rutaLista(L.nombre)}/items/${id}`, { method: 'DELETE' })
}
