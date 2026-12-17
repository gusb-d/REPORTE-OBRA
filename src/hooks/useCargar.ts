// Carga datos asíncronos con estado de carga y error.
import { useCallback, useEffect, useRef, useState } from 'react'
import { avisoError } from '../services/ui'

export function useCargar<T>(fn: (forzar: boolean) => Promise<T>, deps: unknown[] = []) {
  const [datos, setDatos] = useState<T | null>(null)
  const [cargando, setCargando] = useState(true)
  const vigente = useRef(0)

  const recargar = useCallback(async (forzar = true) => {
    const id = ++vigente.current
    setCargando(true)
    try {
      const r = await fn(forzar)
      if (id === vigente.current) setDatos(r)
    } catch (e) {
      avisoError(e)
    } finally {
      if (id === vigente.current) setCargando(false)
    }
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { recargar(false) }, [recargar])
  return { datos, cargando, recargar, setDatos }
}
