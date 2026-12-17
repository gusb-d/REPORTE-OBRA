// Recorrido interactivo: oscurece la pantalla, ilumina el componente real del que se habla
// y (según el paso) pide al usuario que le haga clic para continuar.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { useIonRouter } from '@ionic/react'
import { useSesion, permisos } from '../services/sesion'
import { useTutorialAbierto, cerrarTutorial } from '../services/tutorial'
import { log } from '../services/log'
import { textoDiasEnvio } from '../utils/fechas'
import { armarRecorrido, type PasoTour } from './pasos'

interface Caja { top: number; left: number; width: number; height: number }
const MARGEN = 6 // espacio alrededor del componente iluminado
const ESPERA_MAX = 3000 // ms que se espera a que aparezca el componente

/** Primer elemento visible con ese data-tour (Ionic deja páginas ocultas en el DOM). */
function buscarVisible(ancla: string): HTMLElement | null {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${ancla}"]`))) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0 && !el.closest('.ion-page-hidden')) return el
  }
  return null
}

const esCelular = () => window.innerWidth < 992 // debajo de "lg" el menú se oculta
const menuEl = () => document.querySelector('ion-menu') as (HTMLElement & { open: () => Promise<boolean>; close: () => Promise<boolean> }) | null

export default function TourInteractivo() {
  const sesion = useSesion()
  const abierto = useTutorialAbierto()
  const router = useIonRouter()
  const { pathname } = useLocation()
  const pasos = useMemo(() => armarRecorrido(permisos(sesion), sesion.nombre, textoDiasEnvio()), [sesion])

  const [i, setI] = useState(0)
  const [caja, setCaja] = useState<Caja | null>(null)
  const [noExiste, setNoExiste] = useState(false)
  const elemento = useRef<HTMLElement | null>(null)
  const paso: PasoTour | undefined = pasos[i]
  const correo = sesion.correo || sesion.cuenta?.username || ''

  useEffect(() => { if (abierto) setI(0) }, [abierto])

  const terminar = useCallback((completo: boolean) => {
    log.info(completo ? 'tour.completado' : 'tour.saltado', { paso: paso?.id, de: pasos.length, numero: i + 1 })
    if (esCelular()) menuEl()?.close()
    setCaja(null)
    cerrarTutorial(correo)
  }, [paso, pasos.length, i, correo])

  const siguiente = useCallback(() => {
    if (i >= pasos.length - 1) terminar(true)
    else setI(i + 1)
  }, [i, pasos.length, terminar])

  // ---------- Preparar cada paso: navegar, abrir/cerrar menú y buscar el componente ----------
  useEffect(() => {
    if (!abierto || !paso) return
    setCaja(null)
    setNoExiste(false)
    elemento.current = null
    if (!paso.ancla) return

    if (paso.ruta && !pathname.startsWith(paso.ruta) && paso.ruta !== '/proyecto') router.push(paso.ruta, 'root')
    const menu = menuEl()
    if (esCelular()) { if (paso.menu) menu?.open(); else menu?.close() }

    const inicio = Date.now()
    const t = setInterval(() => {
      const el = buscarVisible(paso.ancla!)
      if (el) {
        clearInterval(t)
        elemento.current = el
        if (!paso.menu) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      } else if (Date.now() - inicio > ESPERA_MAX) {
        clearInterval(t)
        setNoExiste(true)
      }
    }, 120)
    return () => clearInterval(t)
  }, [abierto, i]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Seguir la posición del componente (scroll, animaciones, cambio de tamaño) ----------
  useEffect(() => {
    if (!abierto) return
    let id = 0
    const medir = () => {
      const el = elemento.current
      if (el && el.isConnected) {
        const r = el.getBoundingClientRect()
        setCaja((c) => (c && Math.abs(c.top - r.top) < 0.5 && Math.abs(c.left - r.left) < 0.5 && c.width === r.width && c.height === r.height
          ? c : { top: r.top, left: r.left, width: r.width, height: r.height }))
      }
      id = requestAnimationFrame(medir)
    }
    id = requestAnimationFrame(medir)
    return () => cancelAnimationFrame(id)
  }, [abierto])

  // ---------- Modo 'clic': el clic real en el componente avanza el recorrido ----------
  useEffect(() => {
    if (!abierto || paso?.modo !== 'clic') return
    const alClic = (e: MouseEvent) => {
      const el = elemento.current
      if (el && e.target instanceof Node && el.contains(e.target)) setTimeout(siguiente, 450)
    }
    document.addEventListener('click', alClic, true)
    return () => document.removeEventListener('click', alClic, true)
  }, [abierto, paso, siguiente])

  // Tecla Esc = saltar
  useEffect(() => {
    if (!abierto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') terminar(false) }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [abierto, terminar])

  if (!abierto || !paso) return null

  // ---------- Dibujo ----------
  const vw = window.innerWidth
  const vh = window.innerHeight
  const hueco = caja && !noExiste
    ? { top: caja.top - MARGEN, left: caja.left - MARGEN, width: caja.width + MARGEN * 2, height: caja.height + MARGEN * 2 }
    : null
  const pideClic = !!hueco && paso.modo !== 'ver'

  // Posición de la tarjeta: abajo, arriba, a la derecha o centrada
  const ANCHO = Math.min(360, vw - 24)
  let estiloTarjeta: CSSProperties = { width: ANCHO, left: (vw - ANCHO) / 2, top: vh / 2, transform: 'translateY(-50%)' }
  if (hueco) {
    const alto = 210
    if (hueco.left + hueco.width + ANCHO + 24 < vw && hueco.left < vw / 3 && paso.menu) {
      estiloTarjeta = { width: ANCHO, left: hueco.left + hueco.width + 16, top: Math.min(Math.max(12, hueco.top), vh - alto - 12) }
    } else if (hueco.top + hueco.height + alto + 16 < vh) {
      estiloTarjeta = { width: ANCHO, left: Math.min(Math.max(12, hueco.left), vw - ANCHO - 12), top: hueco.top + hueco.height + 14 }
    } else if (hueco.top - alto - 16 > 0) {
      estiloTarjeta = { width: ANCHO, left: Math.min(Math.max(12, hueco.left), vw - ANCHO - 12), top: Math.max(12, hueco.top - alto - 14) }
    }
  }

  const texto = noExiste && paso.siNoExiste ? paso.siNoExiste : paso.texto
  const buscando = !!paso.ancla && !hueco && !noExiste

  return createPortal(
    <div className="tour-capa" role="dialog" aria-modal="true" aria-label={paso.titulo}>
      {/* Sombra con hueco (solo dibujo) */}
      <svg className="tour-sombra" width={vw} height={vh}>
        <defs>
          <mask id="tour-mascara">
            <rect width={vw} height={vh} fill="white" />
            {hueco && <rect x={hueco.left} y={hueco.top} width={hueco.width} height={hueco.height} rx="10" fill="black" />}
          </mask>
        </defs>
        <rect width={vw} height={vh} fill="rgba(10,10,10,.66)" mask="url(#tour-mascara)" />
      </svg>

      {/* Bloqueos alrededor del hueco: fuera de lo iluminado no se puede hacer clic */}
      {hueco ? (
        <>
          <div className="tour-bloqueo" style={{ top: 0, left: 0, width: vw, height: Math.max(0, hueco.top) }} />
          <div className="tour-bloqueo" style={{ top: hueco.top + hueco.height, left: 0, width: vw, height: Math.max(0, vh - hueco.top - hueco.height) }} />
          <div className="tour-bloqueo" style={{ top: hueco.top, left: 0, width: Math.max(0, hueco.left), height: hueco.height }} />
          <div className="tour-bloqueo" style={{ top: hueco.top, left: hueco.left + hueco.width, width: Math.max(0, vw - hueco.left - hueco.width), height: hueco.height }} />
          <div className={`tour-anillo ${pideClic ? 'pulso' : ''}`} style={hueco} />
          {/* 'ver': el hueco también se bloquea · 'simular': el clic se queda aquí y no ejecuta nada */}
          {paso.modo !== 'clic' && <div className="tour-atrapa" style={{ ...hueco, cursor: paso.modo === 'simular' ? 'pointer' : 'default' }} onClick={paso.modo === 'simular' ? siguiente : undefined} />}
          {pideClic && <div className="tour-mano" style={{ top: hueco.top + hueco.height - 6, left: hueco.left + hueco.width / 2 - 14 }}>👆</div>}
        </>
      ) : <div className="tour-bloqueo" style={{ inset: 0 }} />}

      {/* Tarjeta con la explicación */}
      <div className="tour-tarjeta" style={estiloTarjeta}>
        <div className="tour-progreso">Paso {i + 1} de {pasos.length}</div>
        <h3>{paso.titulo}</h3>
        <p>{buscando ? 'Buscando…' : texto}</p>
        {pideClic && <p className="tour-pista">👆 Haz clic en lo iluminado para continuar</p>}
        <div className="tour-botones">
          <button className="tour-enlace" onClick={() => terminar(false)}>Saltar recorrido</button>
          <span style={{ flex: 1 }} />
          {i > 0 && <button className="tour-boton secundario" onClick={() => setI(i - 1)}>Atrás</button>}
          {(!pideClic || noExiste) && !buscando && (
            <button className="tour-boton" onClick={siguiente}>{i >= pasos.length - 1 ? 'Terminar' : i === 0 ? 'Comenzar' : 'Entendido'}</button>
          )}
          {pideClic && <button className="tour-enlace" onClick={siguiente}>Omitir paso</button>}
        </div>
      </div>
    </div>,
    document.body
  )
}
