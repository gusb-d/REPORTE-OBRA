// Registro de eventos: consola + lotes a /api/log (el servidor los guarda en logs/app-AAAA-MM-DD.log).
// Nunca se registran tokens ni contenido de archivos.
import config from '../config.js'

type Nivel = 'info' | 'aviso' | 'error'
interface Entrada { ts: string; nivel: Nivel; evento: string; usuario: string; ruta: string; datos: unknown }

const contexto = { usuario: '' }
const cola: Entrada[] = []
let temporizador: ReturnType<typeof setTimeout> | null = null

export const fijarUsuario = (correo: string) => { contexto.usuario = correo || '' }

function limpiar(datos: unknown): unknown {
  const err = (v: unknown) => (v instanceof Error ? { mensaje: v.message, status: (v as Error & { status?: number }).status } : v)
  if (datos instanceof Error) return err(datos)
  if (!datos || typeof datos !== 'object') return datos
  return Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, err(v)]))
}

function enviar() {
  temporizador = null
  if (!cola.length || !config.registroEnServidor) { cola.length = 0; return }
  const lote = cola.splice(0, 20)
  fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lote), keepalive: true }).catch(() => {})
  if (cola.length) programar(500)
}

function programar(ms: number) {
  if (!temporizador) temporizador = setTimeout(enviar, ms)
}

function registrar(nivel: Nivel, evento: string, datos?: unknown) {
  const entrada: Entrada = { ts: new Date().toISOString(), nivel, evento, usuario: contexto.usuario, ruta: location.pathname, datos: limpiar(datos) }
  ;(nivel === 'error' ? console.error : nivel === 'aviso' ? console.warn : console.info)(`[${nivel}] ${evento}`, entrada.datos ?? '')
  cola.push(entrada)
  programar(nivel === 'error' ? 200 : 2000)
}

addEventListener('pagehide', enviar)

export const log = {
  info: (evento: string, datos?: unknown) => registrar('info', evento, datos),
  aviso: (evento: string, datos?: unknown) => registrar('aviso', evento, datos),
  error: (evento: string, datos?: unknown) => registrar('error', evento, datos)
}
