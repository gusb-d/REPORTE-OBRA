// Usuarios del sitio vía REST de SharePoint (/web/siteusers): no depende del idioma.
import { sp } from '../services/sharepoint'
import type { Usuario } from './modelos'

interface UsuarioSp { Id: number; Title: string; Email: string; UserPrincipalName: string; LoginName: string }

let _usuarios: Usuario[] | null = null
let _porId = new Map<number, Usuario>()

const mapear = (u: UsuarioSp): Usuario => ({
  id: Number(u.Id),
  nombre: u.Title || '',
  email: (u.Email || '').toLowerCase(),
  upn: (u.UserPrincipalName || '').toLowerCase(),
  claims: (u.LoginName || '').toLowerCase()
})

export async function cargarUsuarios(forzar = false): Promise<Usuario[]> {
  if (_usuarios && !forzar) return _usuarios
  const r = await sp<{ value: UsuarioSp[] }>('/web/siteusers?$select=Id,Title,Email,UserPrincipalName,LoginName,PrincipalType&$filter=PrincipalType eq 1')
  _usuarios = (r?.value || []).map(mapear).filter((u) => u.email || u.upn).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  _porId = new Map(_usuarios.map((u) => [u.id, u]))
  return _usuarios
}

/** Usuario que inició sesión, como lo conoce el sitio (Id para columnas Persona). */
export async function usuarioActual(): Promise<Usuario> {
  const u = mapear(await sp<UsuarioSp>('/web/currentuser?$select=Id,Title,Email,UserPrincipalName,LoginName'))
  if (!_porId.has(u.id)) { _porId.set(u.id, u); _usuarios?.push(u) }
  return u
}

export async function idListaUsuarios() {
  const r = await sp<{ Id: string; Title: string }>('/web/SiteUserInfoList?$select=Id,Title')
  return { id: r.Id, titulo: r.Title }
}

export const usuarioPorId = (id?: number | null) => (id ? _porId.get(Number(id)) || null : null)
export const nombreUsuario = (id?: number | null) => usuarioPorId(id)?.nombre || ''
export function correoUsuario(id?: number | null) {
  const u = usuarioPorId(id)
  return u ? u.email || u.upn : ''
}
