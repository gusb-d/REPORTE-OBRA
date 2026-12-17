import { PublicClientApplication, InteractionRequiredAuthError, type AccountInfo } from '@azure/msal-browser'
import config from '../config.js'
import { sitio } from '../utils/sitio'

// Microsoft Graph: listas, usuarios y correos automáticos
export const SCOPES = ['User.Read', 'Sites.ReadWrite.All', 'Mail.Send']
// SharePoint REST: "Datos adjuntos" y usuarios del sitio (Graph no los maneja)
export const scopesSharePoint = () => [`https://${sitio().hostname}/AllSites.Write`]
// Solo para el panel de Configuración: crear el grupo de administradores, sus miembros
// y los permisos de la lista CONFIG_APP. Requiere consentimiento de administrador.
export const scopesSharePointControl = () => [`https://${sitio().hostname}/AllSites.FullControl`]
// Solo para "Crear columnas faltantes" en Diagnóstico y crear la lista CONFIG_APP
export const SCOPES_ADMIN = ['Sites.Manage.All']

const origen = () => config.auth.redirectUri || window.location.origin

export const msal = new PublicClientApplication({
  auth: {
    clientId: config.auth.clientId,
    authority: `https://login.microsoftonline.com/${config.auth.tenantId}`,
    redirectUri: origen(),
    postLogoutRedirectUri: origen()
  },
  cache: { cacheLocation: 'localStorage' }
})

/** Inicializa MSAL y procesa el regreso del login. Devuelve la cuenta activa o null. */
export async function iniciarAuth(): Promise<AccountInfo | null> {
  await msal.initialize()
  const resp = await msal.handleRedirectPromise()
  if (resp?.account) msal.setActiveAccount(resp.account)
  else if (!msal.getActiveAccount()) {
    const cuentas = msal.getAllAccounts()
    if (cuentas.length) msal.setActiveAccount(cuentas[0])
  }
  return msal.getActiveAccount()
}

export const login = () => msal.loginRedirect({ scopes: SCOPES, prompt: 'select_account' })
export const logout = () => msal.logoutRedirect({ account: msal.getActiveAccount() })

/** Token para los scopes indicados (silencioso; si hace falta, redirige a Microsoft). */
export async function obtenerToken(scopes: string[] = SCOPES): Promise<string> {
  const account = msal.getActiveAccount()
  if (!account) throw new Error('Sesión no iniciada')
  try {
    return (await msal.acquireTokenSilent({ scopes, account })).accessToken
  } catch (e) {
    if (e instanceof InteractionRequiredAuthError) await msal.acquireTokenRedirect({ scopes, account })
    throw e
  }
}

export const obtenerTokenSharePoint = () => obtenerToken(scopesSharePoint())

/** Roles de aplicación (Entra ID) que trae el token de la cuenta. */
export function rolesDeCuenta(cuenta: AccountInfo | null): string[] {
  const roles = (cuenta?.idTokenClaims as { roles?: string[] } | undefined)?.roles
  return Array.isArray(roles) ? roles : []
}
