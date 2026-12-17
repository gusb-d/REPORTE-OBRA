// Seguridad del panel de configuración con permisos de SharePoint (REST /_api).
//
// Todos los usuarios de la app tienen permiso delegado de escritura en el sitio, así que lo que
// impide que cualquiera cambie la configuración son los permisos de la lista CONFIG_APP:
//   * La lista deja de heredar permisos del sitio.
//   * El grupo "Admins Reportes Obra" (config.configuracion.grupoAdmins) puede Editar (Colaborar).
//   * Los propietarios del sitio (Sistemas) conservan Control total.
//   * Todos los demás quedan en Leer: la app necesita leer la lista para aplicar los ajustes.
//
// Estas operaciones piden el permiso delegado AllSites.FullControl (con consentimiento de
// administrador en Entra ID) y solo funcionan para quien es propietario del sitio o del grupo.
import { sp, literal, rutaListaSP } from './sharepoint'
import { scopesSharePointControl } from '../auth/msal'
import { nombreGrupoAdmins, nombreLista } from './configuracion'
import { log } from './log'
import { ErrorApi } from './graph'

const ctl = () => ({ scopes: scopesSharePointControl() })

export interface Grupo { Id: number; Title: string }
export interface Miembro { Id: number; Title: string; Email: string; LoginName: string }
export interface Asignado { principalId: number; nombre: string; tipo: string; permisos: string[] }

const loginDe = (correo: string) => `i:0#.f|membership|${correo.trim().toLowerCase()}`
const TIPOS: Record<number, string> = { 1: 'Usuario', 4: 'Grupo de seguridad', 8: 'Grupo de SharePoint' }

/** Grupo de administradores de la app (null si no existe). */
export async function grupoAdmins(): Promise<Grupo | null> {
  try {
    return await sp<Grupo>(`/web/sitegroups/getbyname('${literal(nombreGrupoAdmins())}')?$select=Id,Title`)
  } catch (e) {
    if (e instanceof ErrorApi && (e.status === 404 || e.status === 400)) return null
    throw e
  }
}

/** Crea el grupo si no existe. Sus miembros pueden agregar o quitar a otros miembros. */
export async function asegurarGrupoAdmins(): Promise<Grupo> {
  const g = await grupoAdmins()
  if (g) return g
  const nuevo = await sp<Grupo>('/web/sitegroups', {
    method: 'POST', ...ctl(),
    body: { Title: nombreGrupoAdmins(), Description: 'Administradores de Reportes de Obra: pueden editar la configuracion', AllowMembersEditMembership: true, OnlyAllowMembersViewMembership: false }
  })
  log.info('permisos.grupo_creado', { grupo: nuevo.Title })
  return nuevo
}

export async function miembrosGrupo(grupoId: number): Promise<Miembro[]> {
  const r = await sp<{ value: Miembro[] }>(`/web/sitegroups/getbyid(${grupoId})/users?$select=Id,Title,Email,LoginName`)
  return (r?.value || []).map((m) => ({ ...m, Email: (m.Email || '').toLowerCase() }))
}

export async function agregarMiembro(grupoId: number, correo: string) {
  await sp(`/web/sitegroups/getbyid(${grupoId})/users`, { method: 'POST', ...ctl(), body: { LoginName: loginDe(correo) } })
  log.info('permisos.miembro_agregado', { correo })
}

export async function quitarMiembro(grupoId: number, correo: string) {
  const m = (await miembrosGrupo(grupoId)).find((x) => x.Email === correo.toLowerCase() || x.LoginName.toLowerCase() === loginDe(correo))
  if (!m) return
  await sp(`/web/sitegroups/getbyid(${grupoId})/users/removebyid(${m.Id})`, { method: 'POST', ...ctl() })
  log.info('permisos.miembro_quitado', { correo })
}

/**
 * Deja el grupo con los administradores indicados: agrega a los que faltan
 * y quita solo a los que dejaron de ser administradores en este cambio.
 */
export async function sincronizarAdmins(agregar: string[], quitar: string[]) {
  const g = await asegurarGrupoAdmins()
  const errores: string[] = []
  for (const c of agregar) { try { await agregarMiembro(g.Id, c) } catch (e) { errores.push(`${c}: ${(e as Error).message}`) } }
  for (const c of quitar) { try { await quitarMiembro(g.Id, c) } catch (e) { errores.push(`${c}: ${(e as Error).message}`) } }
  if (errores.length) throw new Error(`No se pudo actualizar el grupo "${g.Title}": ${errores.join('; ')}`)
}

interface Definicion { Id: number; Name: string; RoleTypeKind: number }
interface AsignacionSp { PrincipalId: number; Member: { Title: string; PrincipalType: number }; RoleDefinitionBindings: Definicion[] }

const definicion = (tipo: number) => sp<Definicion>(`/web/roledefinitions/getbytype(${tipo})?$select=Id,Name,RoleTypeKind`)
const LECTOR = 2 // Leer
const COLABORADOR = 3 // Colaborar (editar elementos)
const ACCESO_LIMITADO = 1

/** Quién tiene acceso a la lista CONFIG_APP y con qué permiso. */
export async function permisosLista(): Promise<{ unicos: boolean; asignados: Asignado[] }> {
  const lista = rutaListaSP(nombreLista())
  const [info, r] = await Promise.all([
    sp<{ HasUniqueRoleAssignments: boolean }>(`${lista}?$select=HasUniqueRoleAssignments`, ctl()),
    sp<{ value: AsignacionSp[] }>(`${lista}/roleassignments?$expand=Member,RoleDefinitionBindings`, ctl())
  ])
  return {
    unicos: !!info?.HasUniqueRoleAssignments,
    asignados: (r?.value || []).map((a) => ({
      principalId: a.PrincipalId,
      nombre: a.Member?.Title || String(a.PrincipalId),
      tipo: TIPOS[a.Member?.PrincipalType] || 'Otro',
      permisos: a.RoleDefinitionBindings.filter((d) => d.RoleTypeKind !== ACCESO_LIMITADO).map((d) => d.Name)
    })).filter((a) => a.permisos.length)
  }
}

/**
 * Protege la lista: rompe la herencia (copiando los permisos actuales), deja en Leer a todos
 * menos a los propietarios del sitio y al grupo de administradores, y da Colaborar al grupo.
 */
export async function protegerLista(): Promise<string[]> {
  const pasos: string[] = []
  const lista = rutaListaSP(nombreLista())
  const grupo = await asegurarGrupoAdmins()
  const propietarios = await sp<{ Id: number }>('/web/associatedownergroup?$select=Id', ctl())
  const [lector, colaborador] = await Promise.all([definicion(LECTOR), definicion(COLABORADOR)])

  const info = await sp<{ HasUniqueRoleAssignments: boolean }>(`${lista}?$select=HasUniqueRoleAssignments`, ctl())
  if (!info?.HasUniqueRoleAssignments) {
    await sp(`${lista}/breakroleinheritance(copyRoleAssignments=true,clearSubscopes=true)`, { method: 'POST', ...ctl() })
    pasos.push('La lista dejo de heredar permisos del sitio')
  }

  const r = await sp<{ value: AsignacionSp[] }>(`${lista}/roleassignments?$expand=Member,RoleDefinitionBindings`, ctl())
  for (const a of r?.value || []) {
    if (a.PrincipalId === grupo.Id || a.PrincipalId === propietarios?.Id) continue
    const deMas = a.RoleDefinitionBindings.filter((d) => d.RoleTypeKind !== LECTOR && d.RoleTypeKind !== ACCESO_LIMITADO)
    if (!deMas.length) continue
    await sp(`${lista}/roleassignments/addroleassignment(principalid=${a.PrincipalId},roledefid=${lector.Id})`, { method: 'POST', ...ctl() })
    for (const d of deMas) {
      await sp(`${lista}/roleassignments/removeroleassignment(principalid=${a.PrincipalId},roledefid=${d.Id})`, { method: 'POST', ...ctl() })
    }
    pasos.push(`${a.Member?.Title || a.PrincipalId}: de ${deMas.map((d) => d.Name).join(', ')} a ${lector.Name}`)
  }

  await sp(`${lista}/roleassignments/addroleassignment(principalid=${grupo.Id},roledefid=${colaborador.Id})`, { method: 'POST', ...ctl() })
  pasos.push(`${grupo.Title}: ${colaborador.Name}`)
  log.info('permisos.lista_protegida', { lista: nombreLista(), pasos })
  return pasos
}
