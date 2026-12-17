// Avisos (toasts) globales: cualquier servicio puede llamar aviso() y la app los muestra.
import { log } from './log'

export type TipoAviso = 'ok' | 'error' | 'info'
type Oyente = (texto: string, tipo: TipoAviso) => void
const oyentes = new Set<Oyente>()

export function escucharAvisos(fn: Oyente) {
  oyentes.add(fn)
  return () => { oyentes.delete(fn) }
}

export const aviso = (texto: string, tipo: TipoAviso = 'ok') => oyentes.forEach((fn) => fn(texto, tipo))

export function avisoError(e: unknown) {
  log.error('ui.error', e)
  aviso(e instanceof Error ? e.message : String(e), 'error')
}
