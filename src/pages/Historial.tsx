// Historial (no editable). Usuario y Gerente ven solo sus proyectos; Aprobador y Administrador, todo.
import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { IonSearchbar, IonSelect, IonSelectOption, IonButton, IonIcon } from '@ionic/react'
import { refreshOutline, timeOutline } from 'ionicons/icons'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import { Vacio, Cargando } from '../components/Comunes'
import { useCargar } from '../hooks/useCargar'
import { useSesion, permisos } from '../services/sesion'
import { listarHistorial } from '../repos/historialRepo'
import { listarProyectos } from '../repos/proyectosRepo'
import { fmtFechaHora } from '../utils/fechas'

export default function Historial() {
  const s = useSesion()
  const puede = permisos(s)
  const { search } = useLocation()
  const [texto, setTexto] = useState(new URLSearchParams(search).get('segmento') || '')
  const [dias, setDias] = useState(30)

  const { datos, cargando, recargar } = useCargar(async (forzar) => {
    let permitidos: Set<string> | null = null
    if (!puede.verTodosLosReportes) {
      const id = s.usuario?.id
      const mios = (await listarProyectos(forzar)).filter((p) => (s.roles.usuario && p.residenteId === id) || (s.roles.gerente && p.gerenteId === id))
      permitidos = new Set(mios.map((p) => p.segmento))
    }
    const movimientos = await listarHistorial(dias)
    return permitidos ? movimientos.filter((m) => permitidos!.has(m.segmento)) : movimientos
  }, [dias])

  const filas = useMemo(() => {
    const t = texto.toLowerCase().trim()
    return (datos || []).filter((m) => !t || m.segmento.toLowerCase().includes(t) || m.proyecto.toLowerCase().includes(t))
  }, [datos, texto])

  return (
    <Pagina titulo="Historial" subtitulo="Envíos, aprobaciones, devoluciones y asignaciones" cargando={cargando} alRefrescar={() => recargar()}
      acciones={<IonButton onClick={() => recargar()}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <div className="fila" style={{ marginBottom: 8 }} data-tour="filtros-historial">
        <IonSearchbar value={texto} onIonInput={(e) => setTexto(e.detail.value || '')} placeholder="Segmento o proyecto" style={{ maxWidth: 340 }} />
        <IonSelect label="Periodo" labelPlacement="stacked" interface="popover" value={dias} onIonChange={(e) => setDias(e.detail.value)} style={{ width: 170 }}>
          <IonSelectOption value={7}>Últimos 7 días</IonSelectOption>
          <IonSelectOption value={30}>Últimos 30 días</IonSelectOption>
          <IonSelectOption value={90}>Últimos 90 días</IonSelectOption>
          <IonSelectOption value={365}>Último año</IonSelectOption>
        </IonSelect>
        <span className="tenue chica">{filas.length} movimiento(s)</span>
      </div>
      {!datos ? <Cargando /> : !filas.length ? <Vacio texto="Sin movimientos en este periodo." icono={timeOutline} /> : (
        <table className="tabla">
          <thead><tr><th>Fecha</th><th>Acción</th><th>Segmento</th><th>Proyecto</th><th>Avance</th><th>Estatus</th><th>Realizó</th><th>Comentarios</th></tr></thead>
          <tbody>
            {filas.map((m) => (
              <tr key={m.id}>
                <td data-etiqueta="Fecha" style={{ whiteSpace: 'nowrap' }}>{fmtFechaHora(m.fecha)}</td>
                <td data-etiqueta="Acción"><b>{m.accion || '-'}</b></td>
                <td data-etiqueta="Segmento">{m.segmento}</td>
                <td data-etiqueta="Proyecto">{m.proyecto}</td>
                <td data-etiqueta="Avance">{m.avance ? `${m.avance}%` : ''}</td>
                <td data-etiqueta="Estatus">{m.estatus && <Estatus valor={m.estatus} />}</td>
                <td data-etiqueta="Realizó">{m.usuario}</td>
                <td data-etiqueta="Comentarios" style={{ maxWidth: 320, wordBreak: 'break-word' }}>{m.comentarios}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Pagina>
  )
}
