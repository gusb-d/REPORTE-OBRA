// Todos los reportes (Aprobador/Administrador) o los de sus proyectos (Gerente). Filtros: estatus y nombre.
import { useMemo, useState, type CSSProperties } from 'react'
import { IonButton, IonIcon, IonSearchbar, IonSelect, IonSelectOption, IonModal, IonHeader, IonToolbar, IonTitle, IonButtons, IonContent, useIonAlert } from '@ionic/react'
import { eyeOutline, trashOutline, closeOutline, refreshOutline, archiveOutline, folderOpenOutline } from 'ionicons/icons'
import config from '../config.js'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import VisorPpt from '../components/VisorPpt'
import { Vacio, Cargando } from '../components/Comunes'
import { useCargar } from '../hooks/useCargar'
import { useSesion, permisos } from '../services/sesion'
import { listarRecientes } from '../repos/reportesRepo'
import { listarProyectos, buscarPorSegmento } from '../repos/proyectosRepo'
import { eliminarReporte } from '../services/flujoReportes'
import { aviso, avisoError } from '../services/ui'
import { fmtFechaHora } from '../utils/fechas'
import type { Reporte } from '../repos/modelos'
import { normEstatus, esExportable } from '../utils/estatus'
import { guardarManual, guardarVarios, describirRuta } from '../services/almacenamiento'

export default function Reportes() {
  const s = useSesion()
  const puede = permisos(s)
  const [guardando, setGuardando] = useState<Record<number, boolean>>({})
  const [masivo, setMasivo] = useState('')
  const [dias, setDias] = useState(30)
  const [estatus, setEstatus] = useState('')
  const [texto, setTexto] = useState('')
  const [enVisor, setEnVisor] = useState<Reporte | null>(null)
  const [alerta] = useIonAlert()

  const { datos, cargando, recargar } = useCargar(async (forzar) => {
    const proyectos = await listarProyectos(forzar)
    let reportes = await listarRecientes(dias)
    if (!puede.verTodosLosReportes) {
      // Gerente: solo reportes de sus proyectos
      const mios = new Set(proyectos.filter((p) => p.gerenteId === s.usuario?.id).map((p) => p.segmento))
      reportes = reportes.filter((r) => mios.has(r.segmento))
    }
    return { proyectos, reportes }
  }, [dias])

  const filas = useMemo(() => {
    const t = texto.toLowerCase()
    return (datos?.reportes || [])
      .map((r) => ({ r, p: buscarPorSegmento(datos!.proyectos, r.segmento) }))
      .filter(({ r }) => !estatus || r.estatus === normEstatus(estatus))
      .filter(({ r, p }) => !t || `${r.segmento} ${p?.proyecto || ''} ${r.responsable} ${r.gerente}`.toLowerCase().includes(t))
  }, [datos, estatus, texto])

  // ---------- Almacenamiento ordenado (año / cliente / proyecto / responsable) ----------
  async function guardarUno(r: Reporte) {
    setGuardando((g) => ({ ...g, [r.id]: true }))
    try {
      const res = await guardarManual(r)
      aviso(`Guardado en ${res.carpetas.join(' / ')}`)
    } catch (e) { avisoError(e) } finally { setGuardando((g) => ({ ...g, [r.id]: false })) }
  }

  function guardarTodos() {
    const revisados = filas.map(({ r }) => r).filter((r) => esExportable(r.estatus))
    if (!revisados.length) return aviso('No hay reportes revisados en la lista actual.', 'info')
    alerta({
      header: 'Guardar en almacenamiento',
      message: `Se guardarán ${revisados.length} reporte(s) revisados de la lista actual, ordenados por año, cliente, proyecto y responsable. Los que ya existan se reemplazan.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, {
        text: 'Guardar', handler: async () => {
          try {
            const { guardados, errores } = await guardarVarios(revisados, (h, t) => setMasivo(`Guardando ${h} de ${t}…`))
            if (errores.length) avisoError(new Error(`${guardados} guardados; ${errores.length} con error: ${errores.slice(0, 3).join(' · ')}`))
            else aviso(`${guardados} reporte(s) guardados.`)
          } catch (e) { avisoError(e) } finally { setMasivo('') }
        }
      }]
    })
  }

  function eliminar(r: Reporte) {
    alerta({
      header: 'Eliminar reporte', message: `Segmento ${r.segmento}, semana ${r.semana}. Borrado lógico.`,
      inputs: [{ name: 'motivo', type: 'textarea', placeholder: 'Motivo' }],
      buttons: [{ text: 'Cancelar', role: 'cancel' }, {
        text: 'Eliminar', role: 'destructive',
        handler: async (v: { motivo: string }) => { try { await eliminarReporte(r, v.motivo); aviso('Reporte eliminado.'); await recargar() } catch (e) { avisoError(e) } }
      }]
    })
  }

  return (
    <Pagina titulo="Reportes" subtitulo={puede.verTodosLosReportes ? 'Todos los reportes' : 'Reportes de mis proyectos'} cargando={cargando} alRefrescar={() => recargar()}
      acciones={<IonButton onClick={() => recargar()}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <div className="fila" style={{ marginBottom: 8 }} data-tour="filtros-reportes">
        <IonSearchbar value={texto} onIonInput={(e) => setTexto(e.detail.value || '')} placeholder="Nombre, segmento o persona" style={{ maxWidth: 340 }} />
        <IonSelect label="Estatus" labelPlacement="stacked" interface="popover" value={estatus} onIonChange={(e) => setEstatus(e.detail.value)} style={{ width: 170 }}>
          <IonSelectOption value="">Todos</IonSelectOption>
          {Object.values(config.valores.reporte).map((e) => <IonSelectOption key={e} value={e}>{e}</IonSelectOption>)}
        </IonSelect>
        <IonSelect label="Periodo" labelPlacement="stacked" interface="popover" value={dias} onIonChange={(e) => setDias(e.detail.value)} style={{ width: 170 }}>
          <IonSelectOption value={7}>Últimos 7 días</IonSelectOption>
          <IonSelectOption value={30}>Últimos 30 días</IonSelectOption>
          <IonSelectOption value={90}>Últimos 90 días</IonSelectOption>
          <IonSelectOption value={365}>Último año</IonSelectOption>
        </IonSelect>
        <span className="tenue chica">{filas.length} reporte(s)</span>
        {puede.almacenar && (
          <IonButton size="small" fill="outline" disabled={!!masivo} onClick={guardarTodos}>
            <IonIcon slot="start" icon={archiveOutline} />{masivo || 'Guardar revisados en almacenamiento'}
          </IonButton>
        )}
      </div>

      {!datos ? <Cargando /> : !filas.length ? <Vacio texto="Sin reportes con esos filtros." /> : (
        <table className="tabla">
          <thead><tr><th>Segmento</th><th>Proyecto</th><th>Semana</th><th>Avance</th><th>Estatus</th><th>Responsable</th><th>Gerente</th><th>Modificado</th><th></th></tr></thead>
          <tbody>
            {filas.map(({ r, p }) => (
              <tr key={r.id}>
                <td data-etiqueta="Segmento"><b>{r.segmento}</b></td>
                <td data-etiqueta="Proyecto">{p?.proyecto || '-'}</td>
                <td data-etiqueta="Semana">{r.semana || '-'}</td>
                <td data-etiqueta="Avance">{r.avance}%</td>
                <td data-etiqueta="Estatus"><Estatus valor={r.estatus} /></td>
                <td data-etiqueta="Responsable">{r.responsable}</td>
                <td data-etiqueta="Gerente">{r.gerente}</td>
                <td data-etiqueta="Modificado">{fmtFechaHora(r.modificado)}</td>
                <td>
                  <div className="fila" style={{ flexWrap: 'nowrap' }}>
                    <IonButton size="small" fill="clear" onClick={() => setEnVisor(r)} title="Ver"><IonIcon icon={eyeOutline} /></IonButton>
                    {puede.almacenar && esExportable(r.estatus) && (
                      <IonButton size="small" fill="clear" disabled={guardando[r.id]} onClick={() => guardarUno(r)} title={`Guardar en ${describirRuta(r, p)}`}>
                        <IonIcon icon={guardando[r.id] ? folderOpenOutline : archiveOutline} />
                      </IonButton>
                    )}
                    {puede.eliminar && <IonButton size="small" fill="clear" color="danger" onClick={() => eliminar(r)} title="Eliminar"><IonIcon icon={trashOutline} /></IonButton>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <IonModal isOpen={!!enVisor} onDidDismiss={() => setEnVisor(null)} style={{ '--width': 'min(1100px, 100%)', '--height': '90vh' } as CSSProperties}>
        <IonHeader><IonToolbar>
          <IonTitle>Segmento {enVisor?.segmento} · {enVisor?.semana}</IonTitle>
          <IonButtons slot="end"><IonButton onClick={() => setEnVisor(null)}><IonIcon icon={closeOutline} /></IonButton></IonButtons>
        </IonToolbar></IonHeader>
        <IonContent className="ion-padding">
          {enVisor?.comentarios && <p><b>Comentarios:</b> {enVisor.comentarios}</p>}
          {enVisor && <VisorPpt reporte={enVisor} alCambiar={() => recargar()} />}
        </IonContent>
      </IonModal>
    </Pagina>
  )
}
