// Modo claro / oscuro / del sistema. Se recuerda en el navegador.
import { useEffect, useState } from 'react'

export type Tema = 'sistema' | 'claro' | 'oscuro'
const CLAVE = 'obra.tema'
const leer = (): Tema => { try { return (localStorage.getItem(CLAVE) as Tema) || 'sistema' } catch { return 'sistema' } }
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

export function aplicarTema(t: Tema = leer()) {
  const oscuro = t === 'oscuro' || (t === 'sistema' && media().matches)
  document.documentElement.classList.toggle('ion-palette-dark', oscuro)
}

export function useTema() {
  const [tema, setTema] = useState<Tema>(leer)
  useEffect(() => {
    aplicarTema(tema)
    try { localStorage.setItem(CLAVE, tema) } catch { /* sin almacenamiento */ }
    const m = media()
    const cambio = () => aplicarTema(tema)
    m.addEventListener('change', cambio)
    return () => m.removeEventListener('change', cambio)
  }, [tema])
  return { tema, setTema }
}
