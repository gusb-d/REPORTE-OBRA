// Detalle de un proyecto: datos, reporte de la semana (enviar/corregir) y reportes anteriores.
import { useMemo, useState, type CSSProperties } from 'react'
import { useParams } from 'react-router-dom'
import {
  IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonButton, IonIcon, IonModal, IonHeader, IonToolbar, IonTitle,
  IonButtons, IonContent, IonInput, IonItem, IonList, IonNote, IonText, IonSpinner, useIonAlert
} from '@ionic/react'
import { sendOutline, eyeOutline, timeOutline, trashOutline, closeOutline, warningOutline } from 'ionicons/icons'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import VisorPpt from '../components/VisorPpt'
import { CampoRO, Vacio, Cargando } from '../components/Comunes'
import { useCargar } from '../hooks/useCargar'
import { useSesion, permisos } from '../services/sesion'
import { obtenerPorSegmento } from '../repos/proyectosRepo'
import { listarPorSegmento } from '../repos/reportesRepo'
import { TAM_MAXIMO } from '../repos/adjuntosRepo'
import { enviarReporte, eliminarReporte, puedeEnviarProyecto } from '../services/flujoReportes'
import { revisar } from '../services/vigilancia'
import { aviso, avisoError } from '../services/ui'
import { semanaISO, esDiaDeEnvio, textoDiasEnvio, fmtFecha, fmtFechaHora, inputAISO, isoAInput } from '../utils/fechas'
import type { Reporte } from '../repos/modelos'
import { es, bloqueado as estaBloqueado } from '../utils/estatus'

export default function Proyecto() {
  const { segmento = '' } = useParams()
  const s = useSesion()
  const puede = permisos(s)
  const [alerta] = useIonAlert()
  const semana = semanaISO()

  const { datos, cargando, recargar } = useCargar(async (forzar) => {
    const proyecto = await obtenerPorSegmento(decodeURIComponent(segmento))
    if (forzar) await revisar(true)
    return { proyecto, reportes: proyecto ? await listarPorSegmento(proyecto.segmento) : [] }
  }, [segmento])

  const p = datos?.proyecto || null
  const reportes = datos?.reportes || []
  const id = s.usuario?.id
  const puedeVer = !!p && (puede.verTodosLosReportes || (s.roles.gerente && p.gerenteId === id) || (s.roles.usuario && p.residenteId === id))
  const delaSemana = reportes.find((r) => r.semana === semana) || null
  const bloqueado = !!delaSemana && estaBloqueado(delaSemana.estatus)
  const puedeEnviar = !!p && puedeEnviarProyecto(p)
  const motivo = !puedeEnviar ? '' : !esDiaDeEnvio() ? `El envío se habilita ${textoDiasEnvio()}.` : bloqueado ? `El reporte de esta semana ya está ${delaSemana!.estatus}.` : ''

  // ---------- Formulario ----------
  const [abierto, setAbierto] = useState(false)
  const [form, setForm] = useState({ avance: 0, fechaInicio: '', fechaFinal: '' })
  const [archivo, setArchivo] = useState<File | null>(null)
  const [enviando, setEnviando] = useState(false)
  const avancePrevio = useMemo(() => reportes.filter((r) => r.semana && r.semana < semana).sort((a, b) => b.semana.localeCompare(a.semana))[0]?.avance ?? null, [reportes, semana])

  function abrir() {
    const base = delaSemana || reportes[0]
    setForm({ avance: delaSemana?.avance ?? base?.avance ?? 0, fechaInicio: isoAInput(base?.fechaInicio), fechaFinal: isoAInput(base?.fechaFinal) })
    setArchivo(null)
    setAbierto(true)
  }

  async function enviar() {
    if (!p || !archivo) return
    setEnviando(true)
    try {
      await enviarReporte({ proyecto: p, avance: form.avance, fechaInicio: inputAISO(form.fechaInicio), fechaFinal: inputAISO(form.fechaFinal), archivo })
      aviso('Reporte enviado. Quedó PENDIENTE de aprobación.')
      setAbierto(false)
      await recargar()
    } catch (e) {
      avisoError(e)
    } finally {
      setEnviando(false)
    }
  }

  // ---------- Visor y borrado ----------
  const [enVisor, setEnVisor] = useState<Reporte | null>(null)
  function eliminar(r: Reporte) {
    alerta({
      header: 'Eliminar reporte', message: `Semana ${r.semana}. El registro se conserva (borrado lógico).`,
      inputs: [{ name: 'motivo', type: 'textarea', placeholder: 'Motivo' }],
      buttons: [{ text: 'Cancelar', role: 'cancel' }, {
        text: 'Eliminar', role: 'destructive',
        handler: async (v: { motivo: string }) => {
          try { await eliminarReporte(r, v.motivo); aviso('Reporte eliminado.'); await recargar() } catch (e) { avisoError(e) }
        }
      }]
    })
  }

  const retrocede = avancePrevio !== null && form.avance < avancePrevio
  const archivoGrande = !!archivo && archivo.size > TAM_MAXIMO

  return (
    <Pagina titulo={p ? `Segmento ${p.segmento}` : 'Proyecto'} subtitulo={p?.proyecto} cargando={cargando} alRefrescar={() => recargar()}>
      {cargando && !datos ? <Cargando /> : !p ? <Vacio texto="Proyecto no encontrado." /> : !puedeVer ? <Vacio texto="No tienes acceso a este proyecto." /> : (
        <>
          <IonCard style={{ margin: '0 0 12px' }}>
            <IonCardHeader>
              <div className="fila">
                <IonCardTitle style={{ fontSize: '1.1rem' }}>Reporte de la semana {semana}</IonCardTitle>
                <Estatus valor={delaSemana?.estatus} />
                <span className="espacio" />
                {puedeEnviar && (
                  <IonButton disabled={!!motivo} onClick={abrir} data-tour="btn-enviar">
                    <IonIcon slot="start" icon={sendOutline} />{delaSemana ? (es(delaSemana.estatus, 'rechazado') ? 'Corregir y reenviar' : 'Reenviar') : 'Enviar reporte'}
                  </IonButton>
                )}
              </div>
            </IonCardHeader>
            <IonCardContent>
              {motivo && <p className="tenue">{motivo}</p>}
              {delaSemana && es(delaSemana.estatus, 'rechazado') && <IonText color="danger"><p><b>Motivo de la devolución:</b> {delaSemana.comentarios || '-'}</p></IonText>}
              <div className="rejilla dos" style={{ marginTop: 8 }}>
                <CampoRO etiqueta="Estatus del proyecto" valor={<Estatus valor={p.estatus} />} />
                <CampoRO etiqueta="Nombre" valor={p.proyecto} />
                <CampoRO etiqueta="Segmento" valor={p.segmento} />
                <CampoRO etiqueta="Supervisor" valor={p.supervisor} />
                <CampoRO etiqueta="Responsable" valor={p.residente} />
                <CampoRO etiqueta="Gerente" valor={p.gerente} />
                <CampoRO etiqueta="Directivo" valor={p.directivo} />
              </div>
            </IonCardContent>
          </IonCard>

          <h2 style={{ fontSize: '1.05rem', margin: '16px 4px 8px' }}>Reportes del proyecto</h2>
          {!reportes.length ? <Vacio texto="Sin reportes todavía." /> : (
            <table className="tabla" data-tour="tabla-reportes">
              <thead><tr><th>Semana</th><th>Avance</th><th>Estatus</th><th>Inicio</th><th>Final</th><th>Enviado</th><th>Comentarios</th><th></th></tr></thead>
              <tbody>
                {reportes.map((r) => (
                  <tr key={r.id}>
                    <td data-etiqueta="Semana">{r.semana || '-'}</td>
                    <td data-etiqueta="Avance">{r.avance}%</td>
                    <td data-etiqueta="Estatus"><Estatus valor={r.estatus} /></td>
                    <td data-etiqueta="Inicio">{fmtFecha(r.fechaInicio)}</td>
                    <td data-etiqueta="Final">{fmtFecha(r.fechaFinal)}</td>
                    <td data-etiqueta="Enviado">{fmtFechaHora(r.modificado)}</td>
                    <td data-etiqueta="Comentarios">{r.comentarios}</td>
                    <td>
                      <div className="fila" style={{ flexWrap: 'nowrap' }}>
                        <IonButton size="small" fill="clear" onClick={() => setEnVisor(r)} title="Ver"><IonIcon icon={eyeOutline} /></IonButton>
                        <IonButton size="small" fill="clear" routerLink={`/historial?segmento=${encodeURIComponent(p.segmento)}`} title="Historial"><IonIcon icon={timeOutline} /></IonButton>
                        {puede.eliminar && <IonButton size="small" fill="clear" color="danger" onClick={() => eliminar(r)} title="Eliminar"><IonIcon icon={trashOutline} /></IonButton>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {/* Formulario de envío */}
      <IonModal isOpen={abierto} onDidDismiss={() => !enviando && setAbierto(false)}>
        <IonHeader><IonToolbar color="primary">
          <IonTitle>Reporte semana {semana}</IonTitle>
          <IonButtons slot="end"><IonButton disabled={enviando} onClick={() => setAbierto(false)}><IonIcon icon={closeOutline} /></IonButton></IonButtons>
        </IonToolbar></IonHeader>
        <IonContent className="ion-padding">
          <IonList>
            <IonItem>
              <IonInput label="Avance (%)" labelPlacement="stacked" type="number" min={0} max={100} value={form.avance}
                onIonInput={(e) => setForm({ ...form, avance: Number(e.detail.value) || 0 })} />
            </IonItem>
            {avancePrevio !== null && (
              <IonItem lines="none">
                <IonNote color={retrocede ? 'warning' : 'medium'}>
                  {retrocede && <IonIcon icon={warningOutline} />} Semana anterior: {avancePrevio}%.{retrocede ? ' El avance es menor; se permite y quedará registrado.' : ''}
                </IonNote>
              </IonItem>
            )}
            <IonItem>
              <IonInput label="Fecha inicio" labelPlacement="stacked" type="date" value={form.fechaInicio} onIonInput={(e) => setForm({ ...form, fechaInicio: e.detail.value || '' })} />
            </IonItem>
            <IonItem>
              <IonInput label="Fecha final" labelPlacement="stacked" type="date" min={form.fechaInicio} value={form.fechaFinal} onIonInput={(e) => setForm({ ...form, fechaFinal: e.detail.value || '' })} />
            </IonItem>
            <IonItem>
              <div style={{ padding: '12px 0', width: '100%' }}>
                <div className="campo-ro"><span className="etiqueta">Archivo del reporte (.pptx, máx. 100 MB)</span></div>
                <input type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={(e) => setArchivo(e.target.files?.[0] || null)} style={{ marginTop: 8 }} />
                {archivoGrande && <IonText color="danger"><p className="chica">El archivo supera los 100 MB.</p></IonText>}
                <p className="tenue chica">Se guarda como dato adjunto del reporte; los anteriores se conservan.</p>
              </div>
            </IonItem>
          </IonList>
          <IonButton expand="block" disabled={enviando || !archivo || archivoGrande || !form.fechaInicio || !form.fechaFinal} onClick={enviar}>
            {enviando ? <><IonSpinner name="crescent" />&nbsp;Enviando…</> : <><IonIcon slot="start" icon={sendOutline} />Enviar reporte</>}
          </IonButton>
        </IonContent>
      </IonModal>

      {/* Visor */}
      <IonModal isOpen={!!enVisor} onDidDismiss={() => setEnVisor(null)} style={{ '--width': 'min(1100px, 100%)', '--height': '90vh' } as CSSProperties}>
        <IonHeader><IonToolbar>
          <IonTitle>Segmento {enVisor?.segmento} · {enVisor?.semana}</IonTitle>
          <IonButtons slot="end"><IonButton onClick={() => setEnVisor(null)}><IonIcon icon={closeOutline} /></IonButton></IonButtons>
        </IonToolbar></IonHeader>
        <IonContent className="ion-padding">{enVisor && <VisorPpt reporte={enVisor} />}</IonContent>
      </IonModal>
    </Pagina>
  )
}
