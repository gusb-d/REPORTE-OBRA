// Sesión y permisos. Vive fuera de React para que los servicios también la lean;
// los componentes la usan con el hook useSesion().
import { useSyncExternalStore } from 'react'
import type { AccountInfo } from '@azure/msal-browser'
import config from '../config.js'
import { graph } from './graph'
import { rolesDeCuenta } from '../auth/msal'
import { cargarUsuarios, usuarioActual } from '../repos/usuariosRepo'
import { log, fijarUsuario } from './log'
import type { Usuario } from '../repos/modelos'
import { cargarConfiguracion, perfilesPanel } from './configuracion'

export interface Roles { administrador: boolean; aprobador: boolean; gerente: boolean; usuario: boolean; analista: boolean }

export interface Sesion {
  cuenta: AccountInfo | null
  nombre: string
  correo: string
  usuario: Usuario | null // usuario del sitio (Id de las columnas Persona)
  roles: Roles // roles efectivos: Entra ID + panel de configuración
  rolesEntra: string[] // los que vienen en el token
  rolesPanel: (keyof Roles)[] // los asignados en el panel (lista CONFIG_APP)
  cargando: boolean
  error: string
}

const SIN_ROLES: Roles = { administrador: false, aprobador: false, gerente: false, usuario: false, analista: false }
let estado: Sesion = { cuenta: null, nombre: '', correo: '', usuario: null, roles: SIN_ROLES, rolesEntra: [], rolesPanel: [], cargando: true, error: '' }
const oyentes = new Set<() => void>()

const fijar = (cambios: Partial<Sesion>) => {
  estado = { ...estado, ...cambios }
  oyentes.forEach((fn) => fn())
}

export const sesionActual = () => estado

export function useSesion(): Sesion {
  return useSyncExternalStore((fn) => { oyentes.add(fn); return () => { oyentes.delete(fn) } }, () => estado)
}

/**
 * Lee los roles del token (Entra ID), la configuración del panel (lista CONFIG_APP)
 * y el usuario del sitio. Los perfiles del panel se SUMAN a los de Entra ID.
 */
export async function cargarSesion(cuenta: AccountInfo | null) {
  if (!cuenta) return fijar({ cuenta: null, cargando: false })
  const r = config.roles as Record<keyof Roles, string>
  const delToken = rolesDeCuenta(cuenta)
  const claves = Object.keys(SIN_ROLES) as (keyof Roles)[]
  const valorRol = (k: keyof Roles) => r[k] || (k === 'analista' ? 'AnalistaFinanciero' : '')
  const deEntra = (k: keyof Roles) => delToken.includes(valorRol(k))
  fijar({ cuenta, roles: SIN_ROLES, rolesEntra: delToken, rolesPanel: [], cargando: true, error: '' })
  try {
    const yo = await graph<{ displayName: string; mail?: string; userPrincipalName: string }>('/me?$select=displayName,mail,userPrincipalName')
    const correo = (yo.mail || yo.userPrincipalName || '').toLowerCase()
    fijarUsuario(correo)
    // Configuración del panel (si la lista no existe, se queda con config.js)
    await cargarConfiguracion()
    const panel = [...new Set([...perfilesPanel(correo), ...perfilesPanel(yo.userPrincipalName || '')])] as (keyof Roles)[]
    const roles = Object.fromEntries(claves.map((k) => [k, deEntra(k) || panel.includes(k)])) as unknown as Roles
    fijar({ nombre: yo.displayName, correo, roles, rolesPanel: panel })
    await cargarUsuarios()
    const usuario = await usuarioActual()
    fijar({ usuario })
    log.info('sesion.iniciada', { roles: delToken, rolesPanel: panel, usuarioSitio: usuario.id })
  } catch (e) {
    log.error('sesion.error', e)
    // Si algo falla, al menos quedan los roles de Entra ID
    if (!Object.values(estado.roles).some(Boolean)) fijar({ roles: Object.fromEntries(claves.map((k) => [k, deEntra(k)])) as unknown as Roles })
    fijar({ error: e instanceof Error ? e.message : String(e) })
  } finally {
    fijar({ cargando: false })
  }
}

/** Qué puede hacer cada perfil. Un solo lugar para cambiar reglas. */
export function permisos(s: Sesion = estado) {
  const { administrador: adm, aprobador: apr, gerente: ger, usuario: usr, analista: ana } = s.roles
  // Perfiles que exportan PDF (config.exportacion.perfiles)
  const exp = (config as unknown as { exportacion?: { perfiles?: (keyof Roles)[] } }).exportacion
  const perfilesExportar = exp?.perfiles || ['administrador', 'aprobador']
  const alm = config.almacenamiento
  const perfilesAlmacen = alm?.perfiles || ['administrador', 'aprobador']
  return {
    algunRol: adm || apr || ger || usr || ana,
    // Analista financiero: consulta todo REPORTE SEMANAL, descarga PowerPoint y exporta CSV/Excel (sin editar)
    verAnalisis: adm || ana,
    verTodosLosReportes: adm || apr,
    verPanelGerente: ger,
    verMisProyectos: usr,
    enviarReportes: usr || adm,
    asignar: adm || ana,
    aprobar: adm || apr,
    editarArchivos: adm || apr,
    eliminar: adm,
    exportar: perfilesExportar.some((r) => s.roles[r]),
    almacenar: !!(alm?.activo && alm?.urlRaiz) && perfilesAlmacen.some((r) => s.roles[r]), // config.almacenamiento.perfiles
    diagnostico: adm,
    configurar: adm, // panel de configuración (además, SharePoint solo deja guardar al grupo de administradores)
    verHistorial: adm || apr || ger || usr
  }
}
export type Permisos = ReturnType<typeof permisos>
