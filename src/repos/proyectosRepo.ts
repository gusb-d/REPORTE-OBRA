import config from '../config.js'
import { graph, graphTodo, rutaLista } from '../services/graph'
import { valor, idPersona, nombrePersona, normSegmento } from './comun'
import type { Proyecto } from './modelos'
import { normEstatus, EN_EJECUCION } from '../utils/estatus'

const L = config.listas.proyectos
// Record<string,string>: así no falla la compilación si en tu config falta alguna clave
const C = L.campos as Record<string, string>
const V = config.valores

interface Item { id: string; fields: Record<string, unknown>; webUrl: string }

function mapear(item: Item): Proyecto {
  const f = item.fields
  return {
    id: Number(item.id),
    segmento: normSegmento(valor(f, C.segmento)), // llave única
    proyecto: valor(f, C.proyecto),
    estatus: normEstatus(valor(f, C.estatus)),
    supervisor: nombrePersona(f, C.supervisor) || valor(f, C.supervisor),
    directivo: nombrePersona(f, C.directivo) || valor(f, C.directivo),
    residenteId: idPersona(f, C.residente),
    residente: nombrePersona(f, C.residente),
    gerenteId: idPersona(f, C.gerente),
    gerente: nombrePersona(f, C.gerente),
    razonSocial: valor(f, C.razonSocial),
    fechaInicio: C.fechaInicio ? ((f[C.fechaInicio] as string) ?? null) : null,
    visible: normEstatus(valor(f, C.visibles)) === normEstatus(V.visibleSi),
    enEjecucion: normEstatus(valor(f, C.estatus)) === EN_EJECUCION,
    webUrl: item.webUrl
  }
}

let _cache: Proyecto[] | null = null

/** Todos los proyectos (se filtran en memoria; la lista es de cientos). */
export async function listarProyectos(forzar = false): Promise<Proyecto[]> {
  if (_cache && !forzar) return _cache
  const ruta = await rutaLista(L.nombre)
  const items = await graphTodo<Item>(`${ruta}/items?expand=fields&$top=500`)
  _cache = items.map(mapear).sort((a, b) => a.segmento.localeCompare(b.segmento, 'es', { numeric: true }))
  return _cache
}

/** Responsable de obra: sus proyectos visibles y en ejecución. */
export const proyectosDeResidente = async (usuarioId: number) =>
  (await listarProyectos()).filter((p) => p.residenteId === usuarioId && p.visible && p.enEjecucion)

/** Gerente: todos los proyectos donde está asignado como gerente. */
export const proyectosDeGerente = async (usuarioId: number) =>
  (await listarProyectos()).filter((p) => p.gerenteId === usuarioId)

export function buscarPorSegmento(lista: Proyecto[], segmento: string) {
  const s = normSegmento(segmento)
  return lista.find((p) => p.segmento === s) || null
}

export const obtenerPorSegmento = async (segmento: string) => buscarPorSegmento(await listarProyectos(), segmento)

/** Solo se cambia residente y gerente; lo demás de PROYECTOS no se toca. */
export async function actualizarAsignacion(id: number, { residenteId, gerenteId }: { residenteId?: number; gerenteId?: number }) {
  const campos: Record<string, string> = {}
  if (residenteId) campos[C.residente + 'LookupId'] = String(residenteId)
  if (gerenteId) campos[C.gerente + 'LookupId'] = String(gerenteId)
  if (!Object.keys(campos).length) return
  await graph(`${await rutaLista(L.nombre)}/items/${id}/fields`, { method: 'PATCH', body: campos })
  _cache = null
}
