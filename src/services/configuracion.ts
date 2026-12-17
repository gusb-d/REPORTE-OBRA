// Panel de configuración: ajustes y perfiles guardados en una lista de SharePoint (CONFIG_APP).
//
//  * Cada elemento de la lista es una clave (columna Title) con su valor en JSON (columna VALOR):
//      ajustes  -> valores que mandan sobre config.js (buzón, aprobadores, días, carpetas...)
//      perfiles -> personas y sus perfiles en la app (se suman a los roles de Entra ID)
//  * Solo se aceptan las claves de CLAVES_EDITABLES: el panel nunca cambia el registro de la app,
//    el sitio ni los nombres de listas y columnas (eso sigue en config.js).
//  * La seguridad real la da SharePoint: la lista tiene permisos únicos y solo el grupo de
//    administradores puede editarla (ver permisosSitio.ts). Todos los demás solo la leen.
//  * SharePoint guarda el historial de versiones de cada elemento: quién cambió qué y cuándo.
import config from '../config.js'
import { graph, graphTodo, siteId, rutaLista, ErrorApi } from './graph'
import { SCOPES_ADMIN } from '../auth/msal'
import { log } from './log'
import { refrescarExportables } from '../utils/estatus'
import { olvidarDestinoPdf } from './exportacion'
import { olvidarRaizAlmacen } from './almacenamiento'

export type Perfil = 'administrador' | 'aprobador' | 'gerente' | 'usuario' | 'analista'

export const PERFILES: { clave: Perfil; nombre: string; descripcion: string }[] = [
  { clave: 'administrador', nombre: 'Administrador', descripcion: 'Todo, incluida esta configuracion' },
  { clave: 'aprobador', nombre: 'Aprobador', descripcion: 'Aprueba, rechaza y ve todos los reportes' },
  { clave: 'gerente', nombre: 'Gerente', descripcion: 'Ve sus proyectos en tiempo real' },
  { clave: 'usuario', nombre: 'Responsable de obra', descripcion: 'Envia los reportes de sus proyectos' },
  { clave: 'analista', nombre: 'Analista financiero', descripcion: 'Consulta, descarga y exporta CSV/Excel' }
]

export interface AjustesExportacion { urlCarpeta?: string; biblioteca?: string; carpeta?: string; estatus?: string[]; perfiles?: Perfil[] }
export interface AjustesAlmacen { activo?: boolean; urlRaiz?: string; guardarAlAprobar?: boolean; pdfEnAlmacen?: boolean; perfiles?: Perfil[] }

export interface Ajustes {
  urlApp?: string
  buzonSistemas?: string
  listaUsuariosId?: string
  actualizacionSegundos?: number
  correosAprobadores?: string[]
  notificarAprobadorAlEnviar?: boolean
  notificarGerenteAlEnviar?: boolean
  diasEnvio?: number[]
  diasRecordatorio?: number[]
  exportacion?: AjustesExportacion
  almacenamiento?: AjustesAlmacen
}

export interface Asignacion { correo: string; nombre: string; perfiles: Perfil[] }

/** Claves que el panel puede cambiar. Cualquier otra que aparezca en la lista se ignora. */
const SIMPLES = ['urlApp', 'buzonSistemas', 'listaUsuariosId', 'actualizacionSegundos', 'correosAprobadores',
  'notificarAprobadorAlEnviar', 'notificarGerenteAlEnviar', 'diasEnvio', 'diasRecordatorio'] as const
const OBJETOS = { exportacion: ['urlCarpeta', 'biblioteca', 'carpeta', 'estatus', 'perfiles'], almacenamiento: ['activo', 'urlRaiz', 'guardarAlAprobar', 'pdfEnAlmacen', 'perfiles'] } as const
const PERFILES_VALIDOS = new Set<string>(PERFILES.map((p) => p.clave))

export const nombreLista = () => config.configuracion?.lista || 'CONFIG_APP'
export const nombreGrupoAdmins = () => config.configuracion?.grupoAdmins || 'Admins Reportes Obra'
const COL_VALOR = 'VALOR'

type Cfg = Record<string, unknown>
const copia = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

/** Solo las claves editables de un objeto (config.js o lo leído de SharePoint). */
function filtrar(origen: Cfg | null | undefined): Ajustes {
  const salida: Cfg = {}
  if (!origen || typeof origen !== 'object') return {}
  for (const k of SIMPLES) if (origen[k] !== undefined) salida[k] = copia(origen[k])
  for (const [k, subclaves] of Object.entries(OBJETOS)) {
    const o = origen[k] as Cfg | undefined
    if (!o || typeof o !== 'object') continue
    const sub: Cfg = {}
    for (const s of subclaves) if (o[s] !== undefined) sub[s] = copia(o[s])
    salida[k] = sub
  }
  return salida as Ajustes
}

/** Valores de config.js tal como venían en el archivo (antes de aplicar el panel). */
const DE_ARCHIVO: Ajustes = filtrar(config as unknown as Cfg)
export const ajustesDeArchivo = (): Ajustes => copia(DE_ARCHIVO)

/** Valores que la app está usando ahora (archivo + panel). */
export const ajustesActuales = (): Ajustes => filtrar(config as unknown as Cfg)

/** Mezcla los ajustes sobre config (en su lugar, para que todos los módulos lo vean). */
export function aplicarAjustes(a: Ajustes) {
  const destino = config as unknown as Cfg
  const limpio = filtrar(a as Cfg)
  for (const k of SIMPLES) if ((limpio as Cfg)[k] !== undefined) destino[k] = (limpio as Cfg)[k]
  for (const k of Object.keys(OBJETOS)) {
    const sub = (limpio as Cfg)[k] as Cfg | undefined
    if (!sub) continue
    if (!destino[k] || typeof destino[k] !== 'object') destino[k] = {}
    Object.assign(destino[k] as Cfg, sub)
  }
  refrescarExportables()
  olvidarDestinoPdf()
  olvidarRaizAlmacen()
}

// ---------------- Estado leído de SharePoint ----------------
interface Elemento { id: string; modificado: string; modificadoPor: string }
export interface EstadoConfig {
  existe: boolean // la lista existe
  ajustes: Ajustes // lo guardado en el panel (solo las claves que se cambiaron)
  asignaciones: Asignacion[]
  elementos: Record<string, Elemento> // clave -> elemento de la lista
  error: string
}
let estado: EstadoConfig = { existe: false, ajustes: {}, asignaciones: [], elementos: {}, error: '' }
export const estadoConfig = () => estado

const normCorreo = (c: unknown) => String(c || '').trim().toLowerCase()

function limpiarAsignaciones(v: unknown): Asignacion[] {
  if (!Array.isArray(v)) return []
  const porCorreo = new Map<string, Asignacion>()
  for (const x of v as Partial<Asignacion>[]) {
    const correo = normCorreo(x?.correo)
    if (!correo.includes('@')) continue
    const perfiles = (Array.isArray(x?.perfiles) ? x.perfiles : []).filter((p) => PERFILES_VALIDOS.has(String(p))) as Perfil[]
    const previo = porCorreo.get(correo)
    porCorreo.set(correo, { correo, nombre: String(x?.nombre || previo?.nombre || correo), perfiles: [...new Set([...(previo?.perfiles || []), ...perfiles])] })
  }
  return [...porCorreo.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

interface ItemLista { id: string; lastModifiedDateTime: string; lastModifiedBy?: { user?: { displayName?: string } }; fields: { Title?: string; VALOR?: string } }

/** Lee la lista CONFIG_APP y aplica los ajustes. Si la lista no existe, se queda con config.js. */
export async function cargarConfiguracion(): Promise<EstadoConfig> {
  const nuevo: EstadoConfig = { existe: false, ajustes: {}, asignaciones: [], elementos: {}, error: '' }
  try {
    const items = await graphTodo<ItemLista>(`${await rutaLista(nombreLista())}/items?expand=fields(select=Title,${COL_VALOR})&$top=100`)
    nuevo.existe = true
    for (const it of items) {
      const clave = String(it.fields?.Title || '').trim().toLowerCase()
      if (!clave) continue
      nuevo.elementos[clave] = { id: it.id, modificado: it.lastModifiedDateTime, modificadoPor: it.lastModifiedBy?.user?.displayName || '' }
      let valor: unknown = null
      try { valor = JSON.parse(it.fields?.[COL_VALOR] || 'null') } catch { log.aviso('config.json_invalido', { clave }); continue }
      if (clave === 'ajustes') nuevo.ajustes = filtrar(valor as Cfg)
      if (clave === 'perfiles') nuevo.asignaciones = limpiarAsignaciones(valor)
    }
    aplicarAjustes(nuevo.ajustes)
  } catch (e) {
    if (!(e instanceof ErrorApi && e.status === 404)) {
      nuevo.error = e instanceof Error ? e.message : String(e)
      log.error('config.carga', e)
    }
  }
  estado = nuevo
  return estado
}

/** Perfiles asignados desde el panel a un correo. */
export const perfilesPanel = (correo: string): Perfil[] =>
  estado.asignaciones.find((a) => a.correo === normCorreo(correo))?.perfiles || []

// ---------------- Guardar ----------------
async function guardarClave(clave: string, valor: unknown) {
  const ruta = await rutaLista(nombreLista())
  const fields = { Title: clave, [COL_VALOR]: JSON.stringify(valor, null, 2) }
  const el = estado.elementos[clave]
  if (el) await graph(`${ruta}/items/${el.id}/fields`, { method: 'PATCH', body: fields })
  else await graph(`${ruta}/items`, { method: 'POST', body: { fields } })
}

const correoValido = (c: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)

/** Revisa los ajustes antes de guardar. Devuelve la lista de problemas (vacía = OK). */
export function validarAjustes(a: Ajustes): string[] {
  const e: string[] = []
  if (a.urlApp && !/^https?:\/\//i.test(a.urlApp)) e.push('La URL de la app debe empezar con https://')
  if (a.buzonSistemas && !correoValido(a.buzonSistemas)) e.push('El buzon de Sistemas no es un correo valido')
  for (const c of a.correosAprobadores || []) if (!correoValido(c)) e.push(`Correo de aprobador no valido: ${c}`)
  if (a.actualizacionSegundos !== undefined && (!(a.actualizacionSegundos >= 15) || a.actualizacionSegundos > 3600)) e.push('La actualizacion debe estar entre 15 y 3600 segundos')
  if (a.diasEnvio && !a.diasEnvio.length) e.push('Elige al menos un dia de envio')
  if (a.exportacion?.urlCarpeta && !/^https:\/\//i.test(a.exportacion.urlCarpeta)) e.push('El link de la carpeta de PDF debe empezar con https://')
  if (a.exportacion?.carpeta && /[^A-Za-z0-9_.-]/.test(a.exportacion.carpeta)) e.push('La carpeta de PDF no debe tener acentos, espacios ni caracteres especiales')
  if (a.exportacion?.estatus && !a.exportacion.estatus.length) e.push('Elige al menos un estatus exportable')
  if (a.almacenamiento?.activo && !/^https:\/\//i.test(a.almacenamiento.urlRaiz || '')) e.push('Con el almacenamiento activo, la carpeta raiz debe ser un link https://')
  return e
}

/** Guarda los ajustes en SharePoint y los aplica de inmediato en esta sesión. */
export async function guardarAjustes(a: Ajustes) {
  const limpio = filtrar(a as Cfg)
  const problemas = validarAjustes(limpio)
  if (problemas.length) throw new Error(problemas.join('. '))
  await guardarClave('ajustes', limpio)
  log.info('config.ajustes_guardados', { claves: Object.keys(limpio) })
  await cargarConfiguracion()
}

/** Guarda las personas y sus perfiles. Exige al menos un administrador. */
export async function guardarAsignaciones(lista: Asignacion[]) {
  const limpias = limpiarAsignaciones(lista).filter((a) => a.perfiles.length)
  if (!limpias.some((a) => a.perfiles.includes('administrador'))) throw new Error('Debe quedar al menos un Administrador en la lista.')
  await guardarClave('perfiles', limpias)
  log.info('config.perfiles_guardados', { personas: limpias.length })
  await cargarConfiguracion()
}

// ---------------- Crear la lista ----------------
/** Crea la lista CONFIG_APP con los valores actuales y a quien la crea como Administrador. */
export async function crearLista(yo: { correo: string; nombre: string }) {
  const sid = await siteId()
  await graph(`/sites/${sid}/lists`, {
    method: 'POST',
    scopes: SCOPES_ADMIN,
    body: {
      displayName: nombreLista(),
      description: 'Configuracion de Reportes de Obra (la edita el panel /configuracion)',
      list: { template: 'genericList' },
      columns: [{ name: COL_VALOR, text: { allowMultipleLines: true, textType: 'plain', linesForEditing: 12 } }]
    }
  })
  log.info('config.lista_creada', { lista: nombreLista() })
  estado = { ...estado, existe: true, elementos: {} }
  await guardarClave('ajustes', ajustesActuales())
  await cargarConfiguracion()
  await guardarClave('perfiles', [{ correo: normCorreo(yo.correo), nombre: yo.nombre, perfiles: ['administrador'] }])
  await cargarConfiguracion()
}
