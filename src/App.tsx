import { useEffect, type ReactElement } from 'react'
import { IonApp, IonRouterOutlet, IonSplitPane, IonSpinner, useIonToast } from '@ionic/react'
import { IonReactRouter } from '@ionic/react-router'
import { Route, Navigate } from 'react-router-dom'
import { checkmarkCircleOutline, alertCircleOutline, informationCircleOutline } from 'ionicons/icons'

import Menu from './components/Menu'
import TourInteractivo from './tour/TourInteractivo'
import Login from './pages/Login'
import SinAcceso from './pages/SinAcceso'
import MisProyectos from './pages/MisProyectos'
import Proyecto from './pages/Proyecto'
import PanelGerente from './pages/PanelGerente'
import Aprobaciones from './pages/Aprobaciones'
import Reportes from './pages/Reportes'
import Exportar from './pages/Exportar'
import Asignacion from './pages/Asignacion'
import Historial from './pages/Historial'
import Diagnostico from './pages/Diagnostico'
import Analisis from './pages/Analisis'
import Configuracion from './pages/Configuracion'

import { useSesion, permisos, type Permisos } from './services/sesion'
import { escucharAvisos } from './services/ui'
import { iniciarVigilancia, detenerVigilancia } from './services/vigilancia'
import { useTema } from './hooks/useTema'
import { yaVioTutorial, abrirTutorial } from './services/tutorial'

/** Pantalla inicial según el perfil. */
function rutaInicial(p: Permisos) {
  if (p.aprobar) return '/aprobaciones'
  if (p.verPanelGerente) return '/panel-gerente'
  if (p.verMisProyectos) return '/mis-proyectos'
  if (p.verAnalisis) return '/analisis'
  return '/historial'
}

/** Si no tiene el permiso, regresa al inicio. */
function Protegida({ si, children }: { si: boolean; children: ReactElement }) {
  return si ? children : <Navigate to="/" replace />
}

function Avisos() {
  const [mostrar] = useIonToast()
  useEffect(() => escucharAvisos((texto, tipo) => {
    mostrar({
      message: texto, duration: tipo === 'error' ? 7000 : 3500, position: 'bottom', swipeGesture: 'vertical',
      color: tipo === 'error' ? 'danger' : tipo === 'info' ? 'dark' : 'success',
      icon: tipo === 'error' ? alertCircleOutline : tipo === 'info' ? informationCircleOutline : checkmarkCircleOutline,
      buttons: [{ text: 'OK', role: 'cancel' }]
    })
  }), [mostrar])
  return null
}

export default function App() {
  const sesion = useSesion()
  const p = permisos(sesion)
  useTema()

  // Primera vez que el usuario entra: se abre el tutorial
  const listo = !!sesion.cuenta && !sesion.cargando && p.algunRol
  useEffect(() => {
    if (listo && !yaVioTutorial(sesion.correo || sesion.cuenta?.username || '')) abrirTutorial()
  }, [listo, sesion.correo]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sesion.cuenta && !sesion.cargando && sesion.usuario) iniciarVigilancia()
    return () => detenerVigilancia()
  }, [sesion.cuenta, sesion.cargando, sesion.usuario])

  return (
    <IonApp>
      <Avisos />
      {sesion.cargando ? (
        <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}><IonSpinner name="crescent" color="primary" /></div>
      ) : !sesion.cuenta ? <Login /> : !p.algunRol ? <SinAcceso /> : (
        <IonReactRouter>
          <IonSplitPane contentId="principal" when="lg">
            <Menu />
            <TourInteractivo />
            <IonRouterOutlet id="principal">
              <Route path="/" element={<Navigate to={rutaInicial(p)} replace />} />
              <Route path="/mis-proyectos" element={<Protegida si={p.verMisProyectos}><MisProyectos /></Protegida>} />
              <Route path="/panel-gerente" element={<Protegida si={p.verPanelGerente}><PanelGerente /></Protegida>} />
              <Route path="/proyecto/:segmento" element={<Proyecto />} />
              <Route path="/aprobaciones" element={<Protegida si={p.aprobar}><Aprobaciones /></Protegida>} />
              <Route path="/reportes" element={<Protegida si={p.verTodosLosReportes || p.verPanelGerente}><Reportes /></Protegida>} />
              <Route path="/exportar" element={<Protegida si={p.exportar}><Exportar /></Protegida>} />
              <Route path="/asignacion" element={<Protegida si={p.asignar}><Asignacion /></Protegida>} />
              <Route path="/historial" element={<Protegida si={p.verHistorial}><Historial /></Protegida>} />
              <Route path="/analisis" element={<Protegida si={p.verAnalisis}><Analisis /></Protegida>} />
              <Route path="/configuracion" element={<Protegida si={p.configurar}><Configuracion /></Protegida>} />
              <Route path="/diagnostico" element={<Protegida si={p.diagnostico}><Diagnostico /></Protegida>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </IonRouterOutlet>
          </IonSplitPane>
        </IonReactRouter>
      )}
    </IonApp>
  )
}
