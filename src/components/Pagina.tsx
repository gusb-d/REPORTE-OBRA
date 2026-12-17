// Estructura común de cada pantalla: barra superior con botón de menú, título y contenido.
import type { ReactNode } from 'react'
import { IonPage, IonHeader, IonToolbar, IonButtons, IonMenuButton, IonTitle, IonContent, IonRefresher, IonRefresherContent, IonProgressBar } from '@ionic/react'

interface Props {
  titulo: string
  subtitulo?: string
  acciones?: ReactNode
  cargando?: boolean
  alRefrescar?: () => Promise<unknown>
  children: ReactNode
}

export default function Pagina({ titulo, subtitulo, acciones, cargando, alRefrescar, children }: Props) {
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start"><IonMenuButton /></IonButtons>
          <IonTitle>
            {titulo}
            {subtitulo && <div style={{ fontSize: '.75rem', fontWeight: 400, opacity: .85 }}>{subtitulo}</div>}
          </IonTitle>
          {acciones && <IonButtons slot="end">{acciones}</IonButtons>}
        </IonToolbar>
        {cargando && <IonProgressBar type="indeterminate" color="primary" />}
      </IonHeader>
      <IonContent className="ion-padding">
        {alRefrescar && (
          <IonRefresher slot="fixed" onIonRefresh={async (e) => { await alRefrescar(); e.detail.complete() }}>
            <IonRefresherContent />
          </IonRefresher>
        )}
        <div className="contenedor">{children}</div>
      </IonContent>
    </IonPage>
  )
}
