import { IonBadge } from '@ionic/react'
import { colorEstatus, SIN_REPORTE } from '../utils/estatus'

export default function Estatus({ valor }: { valor?: string | null }) {
  return <IonBadge color={colorEstatus(valor)}>{valor || SIN_REPORTE}</IonBadge>
}
