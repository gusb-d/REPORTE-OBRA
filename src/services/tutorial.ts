// Recorrido interactivo: se muestra solo la primera vez que cada usuario entra
// y se puede volver a abrir desde el menú ("Ver tutorial"). Los pasos están en src/tour/pasos.ts.
import { useSyncExternalStore } from 'react'

// Si cambias el contenido del tutorial y quieres que todos lo vuelvan a ver, sube la versión.
const VERSION = 'v2' // v2 = recorrido interactivo (todos lo verán una vez)
const clave = (correo: string) => `obra.tutorial.${VERSION}:${(correo || 'anonimo').toLowerCase()}`

let abierto = false
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((fn) => fn())

export const useTutorialAbierto = () =>
  useSyncExternalStore((fn) => { oyentes.add(fn); return () => { oyentes.delete(fn) } }, () => abierto)

export function yaVioTutorial(correo: string) {
  try { return localStorage.getItem(clave(correo)) === 'visto' } catch { return false }
}

export function abrirTutorial() {
  abierto = true
  avisar()
}

/** Cierra el tutorial y lo marca como visto para ese usuario. */
export function cerrarTutorial(correo: string) {
  try { localStorage.setItem(clave(correo), 'visto') } catch { /* sin almacenamiento */ }
  abierto = false
  avisar()
}
