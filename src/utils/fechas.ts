import config from '../config.js'

const TZ = config.zonaHoraria
const DIAS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
export const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

type Fecha = Date | string | number

/** Año, mes, día y día de la semana en la zona horaria configurada. */
export function partesEnZona(fecha: Fecha = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
      .formatToParts(new Date(fecha))
      .map((x) => [x.type, x.value])
  )
  return { y: +p.year, m: +p.month, d: +p.day, diaSemana: DIAS[p.weekday] }
}

/** Semana ISO, ej. "2026-W50". */
export function semanaISO(fecha: Fecha = new Date()): string {
  const { y, m, d } = partesEnZona(fecha)
  const t = new Date(Date.UTC(y, m - 1, d))
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7) + 3) // jueves de esa semana
  const anio = t.getUTCFullYear()
  const pj = new Date(Date.UTC(anio, 0, 4))
  pj.setUTCDate(pj.getUTCDate() - ((pj.getUTCDay() + 6) % 7) + 3)
  const semana = 1 + Math.round((t.getTime() - pj.getTime()) / 604800000)
  return `${anio}-W${String(semana).padStart(2, '0')}`
}

export const esDiaDeEnvio = (fecha: Fecha = new Date()) => config.diasEnvio.includes(partesEnZona(fecha).diaSemana)
export const textoDiasEnvio = () => config.diasEnvio.map((d: number) => NOMBRES_DIA[d]).join(' y ')

export function fmtFecha(iso?: string | null) {
  if (!iso) return '-'
  return new Intl.DateTimeFormat('es-MX', { timeZone: TZ, dateStyle: 'medium' }).format(new Date(iso))
}

export function fmtFechaHora(iso?: string | null) {
  if (!iso) return '-'
  return new Intl.DateTimeFormat('es-MX', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

/** "2026-12-03" (input date) -> ISO a mediodía de México, para que no se recorra el día. */
export const inputAISO = (v: string) => (v ? `${v}T18:00:00Z` : null)

/** ISO -> "2026-12-03" para <input type="date">. */
export function isoAInput(iso?: string | null) {
  if (!iso) return ''
  const { y, m, d } = partesEnZona(iso)
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Sello de fecha y hora local para nombres de archivo: 20261210-153012 */
export function sello(fecha: Fecha = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date(fecha)).map((x) => [x.type, x.value])
  )
  return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`
}

export const haceDias = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

/** Quita acentos y caracteres especiales (para nombres de archivo y carpetas). */
export const sinEspeciales = (t: string) =>
  String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')
