// TODOS los estatus pasan por aquí. Para cambiar sus textos, edita config.js (valores).
// - Para COMPARAR se usa la versión normalizada (mayúsculas, sin espacios extra).
// - Para GUARDAR en SharePoint se usa el texto tal cual está en config.js.
import config from '../config.js'

export const normEstatus = (v: unknown) => String(v ?? '').trim().toUpperCase()

export type ClaveReporte = 'pendiente' | 'aprobado' | 'rechazado' | 'finalizado'
const R = config.valores.reporte as Record<ClaveReporte, string>
const V = config.valores as unknown as { sinReporte?: string; proyectoEnEjecucion: string; estatusProyecto: string[] }

/** Texto exacto para guardar en SharePoint. */
export const GUARDAR: Record<ClaveReporte, string> = { ...R }

/** Versión normalizada para comparar. */
export const EST = {
  pendiente: normEstatus(R.pendiente),
  aprobado: normEstatus(R.aprobado),
  rechazado: normEstatus(R.rechazado),
  finalizado: normEstatus(R.finalizado)
}

export const SIN_REPORTE = V.sinReporte || 'SIN REPORTE'
export const EN_EJECUCION = normEstatus(V.proyectoEnEjecucion)
export const ESTATUS_PROYECTO = V.estatusProyecto.map(normEstatus)
export const ESTATUS_REPORTE = [EST.pendiente, EST.rechazado, EST.aprobado, EST.finalizado]

export const es = (valor: unknown, clave: ClaveReporte) => normEstatus(valor) === EST[clave]

/** Estatus que ya no se pueden reenviar. */
export const bloqueado = (valor: unknown) => es(valor, 'aprobado') || es(valor, 'finalizado')

/** Estatus que se pueden exportar a PDF (config.exportacion.estatus). */
// Es un arreglo que se actualiza en su lugar cuando el panel de Configuración cambia los estatus.
export const EXPORTABLES: string[] = []
export function refrescarExportables() {
  const claves = ((config as unknown as { exportacion?: { estatus?: ClaveReporte[] } }).exportacion?.estatus) || ['aprobado', 'finalizado']
  EXPORTABLES.splice(0, EXPORTABLES.length, ...claves.map((k) => EST[k]).filter(Boolean))
}
refrescarExportables()
export const esExportable = (valor: unknown) => EXPORTABLES.includes(normEstatus(valor))

/** Color de la etiqueta según el papel del estatus (no según el texto). */
export function colorEstatus(valor?: string | null): string {
  const v = normEstatus(valor)
  if (!v || v === normEstatus(SIN_REPORTE)) return 'light'
  if (v === EST.pendiente) return 'warning'
  if (v === EST.aprobado) return 'success'
  if (v === EST.rechazado) return 'danger'
  if (v === EST.finalizado) return 'tertiary'
  if (v === EN_EJECUCION) return 'success'
  return 'medium' // otros estatus de proyecto
}
