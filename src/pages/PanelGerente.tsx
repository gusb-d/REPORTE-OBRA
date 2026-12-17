// Gerente: sus proyectos y el estatus del reporte de la semana, actualizado solo cada N segundos.
import { useMemo, useState } from 'react'
import { IonButton, IonIcon, IonChip, IonSearchbar, IonToggle, IonLabel, IonCard, IonCardContent, useIonRouter } from '@ionic/react'
import { notificationsOutline, refreshOutline, pulseOutline, checkmarkCircleOutline } from 'ionicons/icons'
import config from '../config.js'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import { Vacio, Cargando, BarraAvance } from '../components/Comunes'
import { useSesion } from '../services/sesion'
import { useVigilancia, revisar, pedirPermisoNotificaciones } from '../services/vigilancia'
import { aviso, avisoError } from '../services/ui'
import { fmtFechaHora } from '../utils/fechas'
import { SIN_REPORTE, ESTATUS_REPORTE } from '../utils/estatus'

export default function PanelGerente() {
  const s = useSesion()
  const v = useVigilancia()
  const router = useIonRouter()
  const [texto, setTexto] = useState('')
  const [soloEjecucion, setSoloEjecucion] = useState(true)
  const [permiso, setPermiso] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied')

  const proyectos = useMemo(() => {
    const t = texto.toLowerCase()
    return v.proyectos
      .filter((p) => p.gerenteId === s.usuario?.id)
      .filter((p) => !soloEjecucion || p.enEjecucion)
      .filter((p) => !t || `${p.segmento} ${p.proyecto} ${p.residente}`.toLowerCase().includes(t))
  }, [v.proyectos, texto, soloEjecucion, s.usuario?.id])

  const conteo = (est: string) => proyectos.filter((p) => (v.reportes[p.segmento]?.estatus || SIN_REPORTE) === est).length
  const resumen = [SIN_REPORTE, ...ESTATUS_REPORTE].map((e) => ({ e, n: conteo(e) }))

  async function activar() {
    try {
      const r = await pedirPermisoNotificaciones()
      setPermiso(r)
      aviso(r === 'granted' ? 'Notificaciones activadas.' : 'El navegador no dio permiso para notificaciones.', r === 'granted' ? 'ok' : 'info')
    } catch (e) { avisoError(e) }
  }

  return (
    <Pagina titulo="Mis proyectos (gerente)" subtitulo={`Semana ${v.semana} · se actualiza cada ${config.actualizacionSegundos || 60} s`} alRefrescar={() => revisar(true)}
      acciones={<IonButton onClick={() => revisar(true)}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <div className="fila" style={{ marginBottom: 8 }}>
        <IonChip color="success"><IonIcon icon={pulseOutline} /><IonLabel>Actualizado {fmtFechaHora(v.actualizado)}</IonLabel></IonChip>
        {permiso === 'granted'
          ? <IonChip color="primary"><IonIcon icon={checkmarkCircleOutline} /><IonLabel>Notificaciones activas</IonLabel></IonChip>
          : <IonButton size="small" fill="outline" onClick={activar} data-tour="btn-notificaciones"><IonIcon slot="start" icon={notificationsOutline} />Activar notificaciones</IonButton>}
        <span className="espacio" />
        <IonToggle checked={soloEjecucion} onIonChange={(e) => setSoloEjecucion(e.detail.checked)} labelPlacement="end">Solo en ejecución</IonToggle>
        <IonSearchbar value={texto} onIonInput={(e) => setTexto(e.detail.value || '')} placeholder="Segmento, proyecto o responsable" style={{ maxWidth: 340 }} />
      </div>

      <div className="rejilla" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', marginBottom: 12 }} data-tour="resumen-estatus">
        {resumen.map(({ e, n }) => (
          <IonCard key={e} style={{ margin: 0 }}><IonCardContent style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '1.6rem', fontWeight: 700 }}>{n}</div><Estatus valor={e === SIN_REPORTE ? null : e} />
          </IonCardContent></IonCard>
        ))}
      </div>

      {!v.actualizado ? <Cargando /> : !proyectos.length ? <Vacio texto="No tienes proyectos asignados como gerente." /> : (
        <table className="tabla">
          <thead><tr><th>Segmento</th><th>Proyecto</th><th>Responsable</th><th>Estatus proyecto</th><th>Reporte semana</th><th>Avance</th><th>Actualizado</th></tr></thead>
          <tbody>
            {proyectos.map((p) => {
              const r = v.reportes[p.segmento]
              return (
                <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/proyecto/${encodeURIComponent(p.segmento)}`)}>
                  <td data-etiqueta="Segmento"><b>{p.segmento}</b></td>
                  <td data-etiqueta="Proyecto">{p.proyecto}</td>
                  <td data-etiqueta="Responsable">{p.residente || '-'}</td>
                  <td data-etiqueta="Estatus proyecto"><Estatus valor={p.estatus} /></td>
                  <td data-etiqueta="Reporte semana"><Estatus valor={r?.estatus} /></td>
                  <td data-etiqueta="Avance" style={{ minWidth: 110 }}>{r ? <>{r.avance}%<BarraAvance valor={r.avance} /></> : '-'}</td>
                  <td data-etiqueta="Actualizado">{r ? fmtFechaHora(r.modificado) : '-'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Pagina>
  )
}
