import type { ReactNode } from 'react'
import { IonIcon, IonSpinner } from '@ionic/react'
import { fileTrayOutline } from 'ionicons/icons'

export function CampoRO({ etiqueta, valor }: { etiqueta: string; valor?: ReactNode }) {
  return (
    <div className="campo-ro">
      <span className="etiqueta">{etiqueta}</span>
      <span className="valor">{valor || '-'}</span>
    </div>
  )
}

export function Vacio({ texto, icono = fileTrayOutline }: { texto: string; icono?: string }) {
  return <div className="vacio"><IonIcon icon={icono} />{texto}</div>
}

export function Cargando() {
  return <div className="vacio"><IonSpinner name="crescent" color="primary" /></div>
}

export function BarraAvance({ valor }: { valor: number }) {
  return <div className="barra-avance"><div style={{ width: `${Math.min(100, Math.max(0, valor))}%` }} /></div>
}

/** Logo oficial de Microsoft (cuatro cuadros), según sus guías de marca. */
export function LogoMicrosoft() {
  return (
    <svg viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  )
}
