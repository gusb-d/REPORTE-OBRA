// Menú lateral izquierdo. En pantallas grandes queda fijo; en celular se abre con ☰.
import { IonMenu, IonContent, IonList, IonItem, IonIcon, IonLabel, IonMenuToggle, IonListHeader, IonSegment, IonSegmentButton, IonFooter, IonToolbar, IonBadge } from '@ionic/react'
import type { CSSProperties } from 'react'
import { useLocation } from 'react-router-dom'
import {
  businessOutline, checkmarkDoneOutline, peopleOutline, documentTextOutline, timeOutline, pulseOutline,
  documentAttachOutline, constructOutline, logOutOutline, helpCircleOutline, statsChartOutline, sunnyOutline, moonOutline, phonePortraitOutline, optionsOutline
} from 'ionicons/icons'
import { useSesion, permisos } from '../services/sesion'
import { useVigilancia } from '../services/vigilancia'
import { useTema, type Tema } from '../hooks/useTema'
import { logout } from '../auth/msal'
import { abrirTutorial } from '../services/tutorial'
import { es } from '../utils/estatus'

export interface Opcion { ruta: string; texto: string; icono: string; visible: boolean }

export function opcionesMenu(p: ReturnType<typeof permisos>): Opcion[] {
  return [
    { ruta: '/mis-proyectos', texto: 'Mis proyectos', icono: businessOutline, visible: p.verMisProyectos },
    { ruta: '/panel-gerente', texto: 'Mis proyectos (gerente)', icono: pulseOutline, visible: p.verPanelGerente },
    { ruta: '/aprobaciones', texto: 'Aprobaciones', icono: checkmarkDoneOutline, visible: p.aprobar },
    { ruta: '/reportes', texto: 'Reportes', icono: documentTextOutline, visible: p.verTodosLosReportes || p.verPanelGerente },
    { ruta: '/exportar', texto: 'Exportar PDF', icono: documentAttachOutline, visible: p.exportar },
    { ruta: '/asignacion', texto: 'Asignación', icono: peopleOutline, visible: p.asignar },
    { ruta: '/analisis', texto: 'Análisis financiero', icono: statsChartOutline, visible: p.verAnalisis },
    { ruta: '/historial', texto: 'Historial', icono: timeOutline, visible: p.verHistorial },
    { ruta: '/configuracion', texto: 'Configuración', icono: optionsOutline, visible: p.configurar },
    { ruta: '/diagnostico', texto: 'Diagnóstico', icono: constructOutline, visible: p.diagnostico }
  ].filter((o) => o.visible)
}

const NOMBRE_ROL: Record<string, string> = { administrador: 'Administrador', aprobador: 'Aprobador', gerente: 'Gerente', usuario: 'Responsable de obra', analista: 'Analista financiero' }

export default function Menu() {
  const sesion = useSesion()
  const { pathname } = useLocation()
  const { tema, setTema } = useTema()
  const vigilancia = useVigilancia()
  const pendientesGerente = Object.values(vigilancia.reportes).filter((r) => es(r.estatus, 'pendiente')).length
  const roles = Object.entries(sesion.roles).filter(([, v]) => v).map(([k]) => NOMBRE_ROL[k]).join(' · ')

  return (
    <IonMenu contentId="principal" type="overlay" className="menu-app">
      <IonContent>
        <div className="menu-marca"><img src="/icono.svg" alt="" />REPORTES DE OBRA</div>
        <div className="menu-usuario">
          <div style={{ color: '#fff', fontWeight: 600 }}>{sesion.nombre}</div>
          <div>{roles}</div>
        </div>
        <IonList lines="none" data-tour="menu-lista">
          {opcionesMenu(permisos(sesion)).map((o) => (
            <IonMenuToggle key={o.ruta} autoHide={false}>
              <IonItem routerLink={o.ruta} routerDirection="root" detail={false} className={pathname.startsWith(o.ruta) ? 'activo' : ''} data-tour={`menu-${o.ruta}`}>
                <IonIcon slot="start" icon={o.icono} />
                <IonLabel>{o.texto}</IonLabel>
                {o.ruta === '/panel-gerente' && pendientesGerente > 0 && <IonBadge color="warning" slot="end">{pendientesGerente}</IonBadge>}
              </IonItem>
            </IonMenuToggle>
          ))}
        </IonList>
      </IonContent>
      <IonFooter>
        <IonToolbar style={{ '--background': 'var(--menu-fondo)' } as CSSProperties}>
          <IonListHeader style={{ minHeight: 24 }}>Tema</IonListHeader>
          <IonSegment value={tema} onIonChange={(e) => setTema(e.detail.value as Tema)} style={{ margin: '4px 12px' }} data-tour="selector-tema">
            <IonSegmentButton value="claro" title="Claro"><IonIcon icon={sunnyOutline} /></IonSegmentButton>
            <IonSegmentButton value="sistema" title="Sistema"><IonIcon icon={phonePortraitOutline} /></IonSegmentButton>
            <IonSegmentButton value="oscuro" title="Oscuro"><IonIcon icon={moonOutline} /></IonSegmentButton>
          </IonSegment>
          <IonMenuToggle autoHide={false}>
            <IonItem button lines="none" onClick={abrirTutorial} data-tour="btn-ver-tutorial" style={{ '--background': 'transparent', '--color': '#d6d6d6', margin: '4px 8px 0' } as CSSProperties}>
              <IonIcon slot="start" icon={helpCircleOutline} style={{ color: '#9a9a9a' }} />
              <IonLabel>Ver tutorial</IonLabel>
            </IonItem>
          </IonMenuToggle>
          <IonItem button lines="none" onClick={() => logout()} style={{ '--background': 'transparent', '--color': '#d6d6d6', margin: '4px 8px' } as CSSProperties}>
            <IonIcon slot="start" icon={logOutOutline} style={{ color: '#9a9a9a' }} />
            <IonLabel>Cerrar sesión</IonLabel>
          </IonItem>
        </IonToolbar>
      </IonFooter>
    </IonMenu>
  )
}
