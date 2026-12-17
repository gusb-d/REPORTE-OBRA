// Reportes revisados (aprobados o finalizados): exportar a PDF cuando se necesite
// y preparar el correo semanal al cliente en Outlook.
import { useMemo, useState } from 'react'
import { IonButton, IonIcon, IonSearchbar, IonSpinner, IonText, IonSegment, IonSegmentButton, IonLabel } from '@ionic/react'
import { documentOutline, openOutline, refreshOutline, ribbonOutline } from 'ionicons/icons'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import { Vacio, Cargando } from '../components/Comunes'
import { useCargar } from '../hooks/useCargar'
import { listarRecientes } from '../repos/reportesRepo'
import { listarProyectos, buscarPorSegmento } from '../repos/proyectosRepo'
import { exportarPdf, puedeExportar, descripcionDestino, type PdfExportado } from '../services/exportacion'
import { aviso, avisoError } from '../services/ui'
import { fmtFechaHora, semanaISO } from '../utils/fechas'
import { esExportable, EXPORTABLES } from '../utils/estatus'
import { useSesion, permisos } from '../services/sesion'
import type { Reporte } from '../repos/modelos'

type Periodo = 'semana' | '30' | '90'

export default function Exportar() {
  const s = useSesion()
  const [texto, setTexto] = useState('')
  const [periodo, setPeriodo] = useState<Periodo>('semana')
  const [hechos, setHechos] = useState<Record<number, PdfExportado>>({})
  const [trabajando, setTrabajando] = useState<Record<number, string>>({})
  const semanaActual = semanaISO()

  const { datos, cargando, recargar } = useCargar(async (forzar) => {
    const proyectos = await listarProyectos(forzar)
    const reportes = (await listarRecientes(periodo === '90' ? 90 : 30)).filter((r) => esExportable(r.estatus))
    // Solo los que este usuario puede exportar (Usuario/Gerente: sus proyectos)
    const filas = reportes.map((r) => ({ r, p: buscarPorSegmento(proyectos, r.segmento) })).filter(({ r, p }) => puedeExportar(r, p))
    return filas
  }, [periodo, s.usuario?.id])

  const filas = useMemo(() => {
    const t = texto.toLowerCase()
    return (datos || [])
      .filter(({ r }) => periodo !== 'semana' || r.semana === semanaActual)
      .filter(({ r, p }) => !t || `${r.segmento} ${p?.proyecto || ''} ${p?.razonSocial || ''}`.toLowerCase().includes(t))
      .sort((a, b) => b.r.semana.localeCompare(a.r.semana) || a.r.segmento.localeCompare(b.r.segmento, 'es', { numeric: true }))
  }, [datos, texto, periodo, semanaActual])

  const paso = (id: number, txt: string) => setTrabajando((t) => ({ ...t, [id]: txt }))
  const listo = (id: number) => setTrabajando((t) => { const c = { ...t }; delete c[id]; return c })

  async function exportar(r: Reporte) {
    try {
      const res = await exportarPdf(r, (t) => paso(r.id, t))
      setHechos((h) => ({ ...h, [r.id]: res }))
      aviso('PDF guardado en SharePoint.')
      return res
    } catch (e) { avisoError(e); return null } finally { listo(r.id) }
  }





  return (
    <Pagina titulo="Exportar PDF" subtitulo={`Reportes revisados (${EXPORTABLES.join(' / ')}) para enviar al cliente`} cargando={cargando} alRefrescar={() => recargar()}
      acciones={<IonButton onClick={() => recargar()}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <div className="fila" style={{ marginBottom: 8 }}>
        <IonSegment value={periodo} onIonChange={(e) => setPeriodo(e.detail.value as Periodo)} style={{ maxWidth: 480 }}>
          <IonSegmentButton value="semana"><IonLabel>Esta semana</IonLabel></IonSegmentButton>
          <IonSegmentButton value="30"><IonLabel>30 días</IonLabel></IonSegmentButton>
          <IonSegmentButton value="90"><IonLabel>90 días</IonLabel></IonSegmentButton>
        </IonSegment>
        <IonSearchbar value={texto} onIonInput={(e) => setTexto(e.detail.value || '')} placeholder="Segmento, proyecto o cliente" style={{ maxWidth: 340 }} />
      </div>
      <p className="tenue chica">
        {permisos(s).verTodosLosReportes ? 'Todos los proyectos.' : 'Solo tus proyectos.'} Los PDF se guardan en: {descripcionDestino()}
      </p>

      {!datos ? <Cargando /> : !filas.length ? (
        <Vacio texto={periodo === 'semana' ? `Aún no hay reportes revisados de la semana ${semanaActual}.` : 'No hay reportes revisados en este periodo.'} icono={ribbonOutline} />
      ) : (
        <table className="tabla">
          <thead><tr><th>Semana</th><th>Segmento</th><th>Proyecto</th><th>Cliente</th><th>Avance</th><th>Estatus</th><th>Revisado</th><th></th></tr></thead>
          <tbody>
            {filas.map(({ r, p }) => (
              <tr key={r.id}>
                <td data-etiqueta="Semana">{r.semana}</td>
                <td data-etiqueta="Segmento"><b>{r.segmento}</b></td>
                <td data-etiqueta="Proyecto">{p?.proyecto || '-'}</td>
                <td data-etiqueta="Cliente">{p?.razonSocial || '-'}</td>
                <td data-etiqueta="Avance">{r.avance}%</td>
                <td data-etiqueta="Estatus"><Estatus valor={r.estatus} /></td>
                <td data-etiqueta="Revisado">{fmtFechaHora(r.modificado)}</td>
                <td>
                  {trabajando[r.id] ? <span className="fila"><IonSpinner name="crescent" /><IonText className="chica">{trabajando[r.id]}</IonText></span> : (
                    <div className="fila">
                      <IonButton size="small" fill="outline" onClick={() => exportar(r)} data-tour="btn-exportar-pdf"><IonIcon slot="start" icon={documentOutline} />{hechos[r.id] ? 'Volver a exportar' : 'Exportar PDF'}</IonButton>
                      {hechos[r.id] && <IonButton size="small" fill="clear" href={hechos[r.id].pdf.webUrl} target="_blank"><IonIcon slot="start" icon={openOutline} />Ver PDF</IonButton>}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Pagina>
  )
}
