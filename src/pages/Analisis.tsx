// Analista financiero: consulta de REPORTE SEMANAL (solo lectura), descarga de PowerPoint
// y exportación a CSV / Excel por semana o de la lista completa.
import { useMemo, useState } from 'react'
import {
  IonButton, IonIcon, IonSearchbar, IonSelect, IonSelectOption, IonChip, IonLabel, IonSpinner,
  IonModal, IonHeader, IonToolbar, IonTitle, IonButtons, IonContent, IonList, IonItem
} from '@ionic/react'
import { refreshOutline, downloadOutline, documentTextOutline, gridOutline, closeOutline, layersOutline, barChartOutline } from 'ionicons/icons'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import { Vacio, Cargando } from '../components/Comunes'
import { useCargar } from '../hooks/useCargar'
import { listarTodos } from '../repos/reportesRepo'
import { listarProyectos, buscarPorSegmento } from '../repos/proyectosRepo'
import { listarAdjuntos, descargarAdjunto } from '../repos/adjuntosRepo'
import { armarFilas, exportarCsv, exportarExcel, type FilaReporte } from '../services/exportarDatos'
import { ESTATUS_REPORTE } from '../utils/estatus'
import { aviso, avisoError } from '../services/ui'
import { semanaISO, fmtFecha, fmtFechaHora } from '../utils/fechas'
import type { Adjunto } from '../repos/modelos'

const TODAS = '__todas__'

export default function Analisis() {
  const { datos, cargando, recargar } = useCargar(async (forzar) => {
    const proyectos = await listarProyectos(forzar)
    const reportes = await listarTodos()
    return armarFilas(reportes, (seg) => buscarPorSegmento(proyectos, seg))
  })

  const semanas = useMemo(() => [...new Set((datos || []).map((f) => f.semana).filter(Boolean))].sort().reverse(), [datos])
  const [semanaElegida, setSemana] = useState<string | null>(null)
  const semana = semanaElegida ?? (semanas.includes(semanaISO()) ? semanaISO() : semanas[0] || TODAS)
  const [estatus, setEstatus] = useState('')
  const [texto, setTexto] = useState('')

  const filas = useMemo(() => {
    const t = texto.toLowerCase().trim()
    return (datos || [])
      .filter((f) => semana === TODAS || f.semana === semana)
      .filter((f) => !estatus || f.estatus === estatus)
      .filter((f) => !t || `${f.segmento} ${f.proyecto} ${f.cliente} ${f.responsable} ${f.gerente}`.toLowerCase().includes(t))
  }, [datos, semana, estatus, texto])

  const promedio = filas.length ? Math.round(filas.reduce((s, f) => s + f.avance, 0) / filas.length) : 0
  const alcance = semana === TODAS ? 'Lista_completa' : `Semana_${semana}`
  const tituloAlcance = (semana === TODAS ? 'Lista completa' : `Semana ${semana}`) + (estatus ? ` · ${estatus}` : '') + (texto ? ` · "${texto}"` : '')

  // ---------- Exportar ----------
  const [exportando, setExportando] = useState('')
  async function exportar(tipo: 'csv' | 'xlsx') {
    if (!filas.length) return aviso('No hay reportes para exportar con estos filtros.', 'info')
    setExportando(tipo)
    try {
      if (tipo === 'csv') exportarCsv(filas, alcance)
      else await exportarExcel(filas, alcance, tituloAlcance)
      aviso(`Se descargó el archivo ${tipo === 'csv' ? 'CSV' : 'Excel'} con ${filas.length} reporte(s).`)
    } catch (e) { avisoError(e) } finally { setExportando('') }
  }

  // ---------- Descargar PowerPoint (solo descarga, sin editar) ----------
  const [bajando, setBajando] = useState<Record<number, boolean>>({})
  const [versiones, setVersiones] = useState<{ fila: FilaReporte; adjuntos: Adjunto[] } | null>(null)
  async function descargar(f: FilaReporte) {
    setBajando((b) => ({ ...b, [f.id]: true }))
    try {
      const adj = await listarAdjuntos(f.id)
      if (!adj.length) aviso('Este reporte no tiene archivo adjunto.', 'info')
      else if (adj.length === 1) await descargarAdjunto(f.id, adj[0].nombre)
      else setVersiones({ fila: f, adjuntos: adj })
    } catch (e) { avisoError(e) } finally { setBajando((b) => ({ ...b, [f.id]: false })) }
  }

  return (
    <Pagina titulo="Análisis financiero" subtitulo="Reporte semanal · solo consulta" cargando={cargando} alRefrescar={() => recargar()}
      acciones={<IonButton onClick={() => recargar()}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <div className="fila" style={{ marginBottom: 8 }}>
        <IonSelect data-tour="sel-semana" label="Semana" labelPlacement="stacked" interface="popover" value={semana} onIonChange={(e) => setSemana(e.detail.value)} style={{ width: 200 }}>
          <IonSelectOption value={TODAS}>Lista completa</IonSelectOption>
          {semanas.map((s) => <IonSelectOption key={s} value={s}>{s}{s === semanaISO() ? ' (actual)' : ''}</IonSelectOption>)}
        </IonSelect>
        <IonSelect label="Estatus" labelPlacement="stacked" interface="popover" value={estatus} onIonChange={(e) => setEstatus(e.detail.value)} style={{ width: 160 }}>
          <IonSelectOption value="">Todos</IonSelectOption>
          {ESTATUS_REPORTE.map((e) => <IonSelectOption key={e} value={e}>{e}</IonSelectOption>)}
        </IonSelect>
        <IonSearchbar value={texto} onIonInput={(e) => setTexto(e.detail.value || '')} placeholder="Segmento, proyecto, cliente o persona" style={{ maxWidth: 340 }} />
        <span className="espacio" />
        <IonButton fill="outline" disabled={!!exportando || !filas.length} onClick={() => exportar('csv')} data-tour="btn-csv">
          {exportando === 'csv' ? <IonSpinner name="crescent" /> : <IonIcon slot="start" icon={documentTextOutline} />}CSV
        </IonButton>
        <IonButton disabled={!!exportando || !filas.length} onClick={() => exportar('xlsx')} data-tour="btn-excel">
          {exportando === 'xlsx' ? <IonSpinner name="crescent" /> : <IonIcon slot="start" icon={gridOutline} />}Excel
        </IonButton>
      </div>

      <div className="fila" style={{ marginBottom: 12 }}>
        <IonChip color="primary"><IonIcon icon={layersOutline} /><IonLabel>{tituloAlcance}</IonLabel></IonChip>
        <IonChip><IonLabel>{filas.length} reporte(s)</IonLabel></IonChip>
        <IonChip><IonIcon icon={barChartOutline} /><IonLabel>Avance promedio {promedio}%</IonLabel></IonChip>
        <span className="tenue chica">La exportación incluye exactamente los reportes de esta vista.</span>
      </div>

      {!datos ? <Cargando /> : !filas.length ? <Vacio texto="Sin reportes con estos filtros." /> : (
        <div className="tabla-scroll"><table className="tabla">
          <thead><tr><th>Semana</th><th>Segmento</th><th>Proyecto</th><th>Cliente</th><th>Avance</th><th>Estatus</th><th>Inicio</th><th>Final</th><th>Responsable</th><th>Gerente</th><th>Modificado</th><th></th></tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id}>
                <td data-etiqueta="Semana">{f.semana || '-'}</td>
                <td data-etiqueta="Segmento"><b>{f.segmento}</b></td>
                <td data-etiqueta="Proyecto">{f.proyecto || '-'}</td>
                <td data-etiqueta="Cliente">{f.cliente || '-'}</td>
                <td data-etiqueta="Avance">{f.avance}%</td>
                <td data-etiqueta="Estatus"><Estatus valor={f.estatus} /></td>
                <td data-etiqueta="Inicio">{fmtFecha(f.fechaInicio)}</td>
                <td data-etiqueta="Final">{fmtFecha(f.fechaFinal)}</td>
                <td data-etiqueta="Responsable">{f.responsable}</td>
                <td data-etiqueta="Gerente">{f.gerente}</td>
                <td data-etiqueta="Modificado">{fmtFechaHora(f.modificado)}</td>
                <td>
                  {f.adjuntos && (
                    <IonButton size="small" fill="clear" disabled={bajando[f.id]} onClick={() => descargar(f)} data-tour="btn-descargar" title="Descargar PowerPoint">
                      {bajando[f.id] ? <IonSpinner name="crescent" /> : <IonIcon icon={downloadOutline} />}
                    </IonButton>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}

      {/* Varias versiones del archivo: elegir cuál descargar */}
      <IonModal isOpen={!!versiones} onDidDismiss={() => setVersiones(null)}>
        <IonHeader><IonToolbar color="primary">
          <IonTitle>Segmento {versiones?.fila.segmento} · {versiones?.fila.semana}</IonTitle>
          <IonButtons slot="end"><IonButton onClick={() => setVersiones(null)}><IonIcon icon={closeOutline} /></IonButton></IonButtons>
        </IonToolbar></IonHeader>
        <IonContent className="ion-padding">
          <p className="tenue">Este reporte tiene varias versiones. La primera es la más reciente.</p>
          <IonList>
            {versiones?.adjuntos.map((a, i) => (
              <IonItem key={a.nombre} button onClick={() => descargarAdjunto(versiones.fila.id, a.nombre).catch(avisoError)}>
                <IonIcon slot="start" icon={downloadOutline} />
                <IonLabel className="ion-text-wrap">{i === 0 && <b>(más reciente) </b>}{a.nombre}</IonLabel>
              </IonItem>
            ))}
          </IonList>
        </IonContent>
      </IonModal>
    </Pagina>
  )
}
