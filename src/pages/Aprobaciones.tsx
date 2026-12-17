// Aprobador / Administrador: reportes PENDIENTES, visor, aprobar o rechazar.
import { useEffect, useMemo, useState } from 'react'
import {
  IonCard, IonCardContent, IonList, IonItem, IonLabel, IonSearchbar, IonButton, IonIcon, IonModal, IonHeader, IonToolbar,
  IonTitle, IonButtons, IonContent, IonTextarea, IonCheckbox, IonText, IonBadge, IonNote
} from '@ionic/react'
import { checkmarkCircleOutline, closeCircleOutline, refreshOutline, closeOutline, attachOutline, trendingDownOutline, happyOutline } from 'ionicons/icons'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import VisorPpt from '../components/VisorPpt'
import { CampoRO, Vacio, Cargando } from '../components/Comunes'
import { useCargar } from '../hooks/useCargar'
import { listarPendientes } from '../repos/reportesRepo'
import { listarProyectos, buscarPorSegmento } from '../repos/proyectosRepo'
import { aprobarReporte, rechazarReporte, estatusAlAprobar, avanceAnterior } from '../services/flujoReportes'
import { aviso, avisoError } from '../services/ui'
import { fmtFecha, fmtFechaHora } from '../utils/fechas'
import type { Reporte } from '../repos/modelos'
import { es, GUARDAR } from '../utils/estatus'

export default function Aprobaciones() {
  const { datos, cargando, recargar } = useCargar(async (forzar) => ({ proyectos: await listarProyectos(forzar), pendientes: await listarPendientes() }))
  const [buscar, setBuscar] = useState('')
  const [actual, setActual] = useState<Reporte | null>(null)
  const [previo, setPrevio] = useState<number | null>(null)
  const [trabajando, setTrabajando] = useState(false)

  const pendientes = useMemo(() => (datos?.pendientes || []).filter((r) => !buscar || r.segmento.includes(buscar.trim())), [datos, buscar])
  const proyecto = actual && datos ? buscarPorSegmento(datos.proyectos, actual.segmento) : null
  const resultado = actual ? estatusAlAprobar(actual) : ''
  const finaliza = es(resultado, 'finalizado')

  useEffect(() => {
    if (!datos) return
    setActual((a) => datos.pendientes.find((r) => r.id === a?.id) || datos.pendientes[0] || null)
  }, [datos])

  useEffect(() => {
    setPrevio(null)
    if (actual) avanceAnterior(actual.segmento, actual.semana).then(setPrevio).catch(() => {})
  }, [actual])

  // Aprobar (2 pasos: el estatus cambia solo al confirmar)
  const [modalAprobar, setModalAprobar] = useState(false)
  const [comentarioAprobar, setComentarioAprobar] = useState('')
  const [confirmo, setConfirmo] = useState(false)
  async function aprobar() {
    if (!actual) return
    setTrabajando(true)
    try {
      const est = await aprobarReporte(actual, comentarioAprobar)
      aviso(`Reporte ${est}. Se notificó por correo.`)
      setModalAprobar(false)
      setActual(null)
      await recargar()
    } catch (e) { avisoError(e) } finally { setTrabajando(false) }
  }

  // Rechazar
  const [modalRechazo, setModalRechazo] = useState(false)
  const [motivo, setMotivo] = useState('')
  async function rechazar() {
    if (!actual) return
    setTrabajando(true)
    try {
      await rechazarReporte(actual, motivo)
      aviso('Reporte devuelto. Se notificó por correo.')
      setModalRechazo(false)
      setMotivo('')
      setActual(null)
      await recargar()
    } catch (e) { avisoError(e) } finally { setTrabajando(false) }
  }

  return (
    <Pagina titulo="Aprobaciones" subtitulo="Cambia el estatus de los reportes" cargando={cargando} alRefrescar={() => recargar()}
      acciones={<IonButton onClick={() => recargar()}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <div className="bandeja">
        <IonCard style={{ margin: 0 }} data-tour="lista-pendientes">
          <IonSearchbar value={buscar} onIonInput={(e) => setBuscar(e.detail.value || '')} placeholder="Buscar por segmento" />
          {!datos ? <Cargando /> : !pendientes.length ? <Vacio texto="No hay reportes pendientes." icono={happyOutline} /> : (
            <IonList style={{ maxHeight: '65vh', overflowY: 'auto' }}>
              {pendientes.map((r) => (
                <IonItem key={r.id} button detail={false} color={actual?.id === r.id ? 'light' : undefined} onClick={() => setActual(r)}>
                  <IonLabel>
                    <h2><b>Segmento {r.segmento}</b></h2>
                    <p>{r.responsable}</p>
                    <p className="chica">{r.semana} · {fmtFechaHora(r.modificado)}</p>
                  </IonLabel>
                  <div slot="end" style={{ textAlign: 'right' }}>
                    <IonBadge color="medium">{r.avance}%</IonBadge>
                    {r.tieneAdjuntos && <div><IonIcon icon={attachOutline} /></div>}
                  </div>
                </IonItem>
              ))}
            </IonList>
          )}
        </IonCard>

        {actual ? (
          <div className="rejilla">
            <IonCard style={{ margin: 0 }}><IonCardContent>
              <div className="rejilla dos">
                <CampoRO etiqueta="Segmento" valor={actual.segmento} />
                <CampoRO etiqueta="Proyecto" valor={proyecto?.proyecto} />
                <CampoRO etiqueta="Avance" valor={<>
                  <b>{actual.avance}%</b>
                  {previo !== null && <IonNote color={actual.avance < previo ? 'warning' : 'medium'}> (anterior {previo}%{actual.avance < previo && <> <IonIcon icon={trendingDownOutline} /> retrocede</>})</IonNote>}
                </>} />
                <CampoRO etiqueta="Estatus" valor={<Estatus valor={actual.estatus} />} />
                <CampoRO etiqueta="Fecha inicio" valor={fmtFecha(actual.fechaInicio)} />
                <CampoRO etiqueta="Fecha final" valor={fmtFecha(actual.fechaFinal)} />
                <CampoRO etiqueta="Responsable" valor={actual.responsable} />
                <CampoRO etiqueta="Gerente" valor={actual.gerente} />
                <CampoRO etiqueta="Inicio del proyecto" valor={fmtFecha(proyecto?.fechaInicio)} />
                <CampoRO etiqueta="Semana" valor={actual.semana} />
              </div>
              {finaliza && <IonText color="tertiary"><p>Avance al 100%: si lo apruebas quedará <b>{resultado}</b> (se pedirá confirmación).</p></IonText>}
              <div className="fila" style={{ marginTop: 12 }}>
                <IonButton color="success" style={{ flex: 1 }} data-tour="btn-aprobar" disabled={trabajando} onClick={() => { setComentarioAprobar(''); setConfirmo(false); setModalAprobar(true) }}>
                  <IonIcon slot="start" icon={checkmarkCircleOutline} />Aprobar
                </IonButton>
                <IonButton color="danger" style={{ flex: 1 }} data-tour="btn-rechazar" disabled={trabajando} onClick={() => setModalRechazo(true)}>
                  <IonIcon slot="start" icon={closeCircleOutline} />Rechazar
                </IonButton>
              </div>
            </IonCardContent></IonCard>
            <IonCard style={{ margin: 0 }} data-tour="visor"><IonCardContent><VisorPpt reporte={actual} alCambiar={() => recargar()} /></IonCardContent></IonCard>
          </div>
        ) : datos && <Vacio texto="Selecciona un reporte." />}
      </div>

      <IonModal isOpen={modalAprobar} onDidDismiss={() => !trabajando && setModalAprobar(false)}>
        <IonHeader><IonToolbar color="success">
          <IonTitle>{finaliza ? 'Aprobar y finalizar' : 'Aprobar reporte'}</IonTitle>
          <IonButtons slot="end"><IonButton onClick={() => setModalAprobar(false)}><IonIcon icon={closeOutline} /></IonButton></IonButtons>
        </IonToolbar></IonHeader>
        <IonContent className="ion-padding">
          {actual && <>
            <p>Segmento <b>{actual.segmento}</b> · semana {actual.semana} · avance <b>{actual.avance}%</b></p>
            <p>El estatus cambiará de <Estatus valor={GUARDAR.pendiente} /> a <Estatus valor={resultado} /> y se notificará por correo.</p>
            {finaliza && (
              <IonItem lines="none">
                <IonCheckbox checked={confirmo} onIonChange={(e) => setConfirmo(e.detail.checked)} labelPlacement="end" justify="start">
                  <span style={{ whiteSpace: 'normal' }}>Revisé el reporte y confirmo que el proyecto llegó al <b>100%</b>. Quedará {resultado} y ya no se podrá reenviar.</span>
                </IonCheckbox>
              </IonItem>
            )}
            <IonTextarea label="Comentarios (opcional)" labelPlacement="stacked" fill="outline" rows={3} value={comentarioAprobar} onIonInput={(e) => setComentarioAprobar(e.detail.value || '')} style={{ marginTop: 12 }} />
            <IonButton expand="block" color="success" style={{ marginTop: 16 }} disabled={trabajando || (finaliza && !confirmo)} onClick={aprobar}>
              {trabajando ? 'Guardando…' : finaliza ? 'Aprobar y finalizar' : 'Aprobar'}
            </IonButton>
          </>}
        </IonContent>
      </IonModal>

      <IonModal isOpen={modalRechazo} onDidDismiss={() => !trabajando && setModalRechazo(false)}>
        <IonHeader><IonToolbar color="danger">
          <IonTitle>Devolver reporte</IonTitle>
          <IonButtons slot="end"><IonButton onClick={() => setModalRechazo(false)}><IonIcon icon={closeOutline} /></IonButton></IonButtons>
        </IonToolbar></IonHeader>
        <IonContent className="ion-padding">
          <IonTextarea label="Motivo de la devolución (se envía por correo)" labelPlacement="stacked" fill="outline" rows={6} value={motivo} onIonInput={(e) => setMotivo(e.detail.value || '')} />
          <IonButton expand="block" color="danger" style={{ marginTop: 16 }} disabled={trabajando || !motivo.trim()} onClick={rechazar}>Rechazar y notificar</IonButton>
        </IonContent>
      </IonModal>
    </Pagina>
  )
}
