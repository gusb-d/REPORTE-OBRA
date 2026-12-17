// Tipos de config.js.
// TypeScript usa este archivo en lugar de "adivinar" los tipos a partir de config.js,
// así la compilación NO falla si a tu config.js le falta una clave opcional o tiene una de más.
// Las claves con "?" son opcionales: el código usa un valor por defecto si no están.

type Perfil = 'administrador' | 'aprobador' | 'gerente' | 'usuario' | 'analista'
type ClaveReporte = 'pendiente' | 'aprobado' | 'rechazado' | 'finalizado'

interface Lista {
  nombre: string
  campos: Record<string, string>
  crear?: Record<string, string>
}

interface Configuracion {
  auth: { clientId: string; tenantId: string; redirectUri?: string }
  sharepoint: { hostname: string; sitePath: string }
  urlApp: string
  listaUsuariosId?: string

  roles: Record<Exclude<Perfil, 'analista'>, string> & { analista?: string }
  correosAprobadores?: string[]
  aprobador?: string // formato anterior
  buzonSistemas?: string
  notificarAprobadorAlEnviar?: boolean
  notificarGerenteAlEnviar?: boolean
  actualizacionSegundos?: number
  registroEnServidor?: boolean

  exportacion?: {
    biblioteca?: string
    carpeta?: string
    urlCarpeta?: string // link de una carpeta de SharePoint; si se llena, manda sobre biblioteca/carpeta
    estatus?: ClaveReporte[]
    perfiles?: Perfil[]
  }


  almacenamiento?: {
    activo?: boolean
    urlRaiz?: string
    guardarAlAprobar?: boolean
    pdfEnAlmacen?: boolean
    perfiles?: Perfil[]
  }

  configuracion?: {
    lista?: string // lista de SharePoint donde el panel guarda los ajustes (default CONFIG_APP)
    grupoAdmins?: string // grupo de SharePoint con permiso de editar esa lista
  }

  zonaHoraria: string
  diasEnvio: number[]
  diasRecordatorio?: number[]

  valores: {
    visibleSi: string
    eliminadoSi?: string
    eliminadoNo?: string
    proyectoEnEjecucion: string
    estatusProyecto: string[]
    reporte: Record<ClaveReporte, string>
    sinReporte?: string
  }

  listas: {
    proyectos: Lista
    reportes: Lista
    historial: Lista
  }
}

declare const config: Configuracion
export default config
