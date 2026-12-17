// Tipos de datos de la app (independientes de SharePoint).
// Cuando exista la API en C#, estos mismos tipos serán los DTO.

export interface Usuario {
  id: number // Id del usuario en el sitio (lo que guardan las columnas Persona)
  nombre: string
  email: string
  upn: string
  claims: string
}

export interface Proyecto {
  id: number
  segmento: string // llave única
  proyecto: string
  estatus: string
  supervisor: string
  directivo: string
  residente: string
  residenteId: number | null
  gerente: string
  gerenteId: number | null
  razonSocial: string
  fechaInicio: string | null
  visible: boolean
  enEjecucion: boolean
  webUrl: string
}

export interface Reporte {
  id: number
  segmento: string
  avance: number
  estatus: string
  fechaInicio: string | null
  fechaFinal: string | null
  responsable: string
  responsableId: number | null
  gerente: string
  gerenteId: number | null
  semana: string
  comentarios: string
  eliminado: boolean
  tieneAdjuntos: boolean
  creado: string
  modificado: string
  creadoPor: string
  webUrl: string
}

export interface Movimiento {
  id: number
  fecha: string
  usuario: string
  segmento: string
  proyecto: string
  avance: string
  estatus: string
  responsable: string
  gerente: string
  comentarios: string
  accion: string
  reporteId: string
}

export interface Adjunto {
  nombre: string
  url: string // ruta relativa al servidor
}
