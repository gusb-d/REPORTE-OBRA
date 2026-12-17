import { IonPage, IonContent, IonCard, IonCardContent, IonButton, IonText } from '@ionic/react'
import { login } from '../auth/msal'
import { useSesion } from '../services/sesion'
import { LogoMicrosoft } from '../components/Comunes'
import { useTema } from '../hooks/useTema'

export default function Login() {
  const { error } = useSesion()
  useTema()
  return (
    <IonPage>
      <IonContent className="login-fondo">
        <IonCard className="login-caja">
          <IonCardContent>
            <img className="logo-app" src="/icono.svg" alt="" />
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 4px' }}>Reportes de Obra</h1>
            <p className="tenue" style={{ marginBottom: 24 }}>Inicia sesión con tu cuenta de la empresa</p>
            <IonButton expand="block" className="boton-microsoft" onClick={() => login()}>
              <LogoMicrosoft />
              Iniciar sesión con Microsoft
            </IonButton>
            {error && <IonText color="danger"><p>{error}</p></IonText>}
          </IonCardContent>
        </IonCard>
      </IonContent>
    </IonPage>
  )
}
