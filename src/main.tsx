import { createRoot } from 'react-dom/client'
import { setupIonicReact } from '@ionic/react'

/* Estilos base de Ionic */
import '@ionic/react/css/core.css'
import '@ionic/react/css/normalize.css'
import '@ionic/react/css/structure.css'
import '@ionic/react/css/typography.css'
import '@ionic/react/css/padding.css'
import '@ionic/react/css/flex-utils.css'
import '@ionic/react/css/display.css'
/* Modo oscuro controlado por clase (.ion-palette-dark en <html>) */
import '@ionic/react/css/palettes/dark.class.css'
import './theme/variables.css'
import './theme/global.css'

import App from './App'
import { iniciarAuth } from './auth/msal'
import { cargarSesion } from './services/sesion'
import { aplicarTema } from './hooks/useTema'
import { log } from './services/log'

setupIonicReact({ mode: 'md' })
aplicarTema()

addEventListener('error', (e) => log.error('navegador.error', { mensaje: e.message, archivo: e.filename, linea: e.lineno }))
addEventListener('unhandledrejection', (e) => log.error('navegador.promesa', e.reason instanceof Error ? e.reason : { mensaje: String(e.reason) }))

createRoot(document.getElementById('root')!).render(<App />)

iniciarAuth()
  .then((cuenta) => cargarSesion(cuenta))
  .catch((e) => {
    log.error('auth.error', e)
    cargarSesion(null)
  })
