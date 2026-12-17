import { IonPage, IonContent, IonCard, IonCardContent, IonButton, IonIcon } from '@ionic/react'
import { lockClosedOutline } from 'ionicons/icons'
import config from '../config.js'
import { useSesion } from '../services/sesion'
import { logout } from '../auth/msal'

export default function SinAcceso() {
  const s = useSesion()
  const roles = Object.values(config.roles as Record<string, string>).join(', ')
  return (
    <IonPage>
      <IonContent className="login-fondo">
        <IonCard className="login-caja">
          <IonCardContent>
            <IonIcon icon={lockClosedOutline} style={{ fontSize: 48 }} color="primary" />
            <h1 style={{ fontSize: '1.3rem', fontWeight: 700 }}>Sin acceso</h1>
            <p>Tu cuenta ({s.correo || s.cuenta?.username}) no tiene un perfil asignado en esta aplicación.</p>
            <p className="tenue chica">Pide al equipo de Sistemas que te asigne uno de estos roles: {roles}.</p>
            {s.error && <p className="tenue chica">Detalle: {s.error}</p>}
            <IonButton fill="outline" onClick={() => logout()}>Cerrar sesión</IonButton>
          </IonCardContent>
        </IonCard>
      </IonContent>
    </IonPage>
  )
}
