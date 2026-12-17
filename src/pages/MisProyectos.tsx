// Responsable de obra: sus proyectos (visibles y en ejecución) con el estatus del reporte de la semana.
import { useMemo, useState } from 'react'
import { IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent, IonSearchbar, IonChip, IonIcon, IonButton, IonText } from '@ionic/react'
import { refreshOutline, calendarOutline, businessOutline } from 'ionicons/icons'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import { CampoRO, Vacio, Cargando, BarraAvance } from '../components/Comunes'
import { useSesion } from '../services/sesion'
import { useVigilancia, revisar } from '../services/vigilancia'
import { esDiaDeEnvio, textoDiasEnvio } from '../utils/fechas'
import { es } from '../utils/estatus'

export default function MisProyectos() {
  const s = useSesion()
  const v = useVigilancia()
  const [texto, setTexto] = useState('')
  const habilitado = esDiaDeEnvio()

  const proyectos = useMemo(() => {
    const t = texto.toLowerCase()
    return v.proyectos.filter((p) => p.residenteId === s.usuario?.id && (!t || `${p.segmento} ${p.proyecto}`.toLowerCase().includes(t)))
  }, [v.proyectos, texto, s.usuario?.id])

  return (
    <Pagina titulo="Mis proyectos" subtitulo={`Semana ${v.semana}`} alRefrescar={() => revisar(true)}
      acciones={<IonButton onClick={() => revisar(true)}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <div className="fila" style={{ marginBottom: 8 }}>
        <IonChip color={habilitado ? 'success' : 'medium'}>
          <IonIcon icon={calendarOutline} />
          <span>{habilitado ? 'Envío habilitado hoy' : `Envío: ${textoDiasEnvio()}`}</span>
        </IonChip>
        <span className="espacio" />
        <IonSearchbar value={texto} onIonInput={(e) => setTexto(e.detail.value || '')} placeholder="Buscar segmento o proyecto" style={{ maxWidth: 360 }} />
      </div>

      {!v.actualizado ? <Cargando /> : !proyectos.length ? <Vacio texto="No tienes proyectos en ejecución asignados." icono={businessOutline} /> : (
        <div className="rejilla tarjetas">
          {proyectos.map((p) => {
            const r = v.reportes[p.segmento]
            return (
              <IonCard key={p.id} routerLink={`/proyecto/${encodeURIComponent(p.segmento)}`} button style={{ margin: 0 }} data-tour="tarjeta-proyecto">
                <IonCardHeader>
                  <div className="fila"><IonCardSubtitle>Segmento {p.segmento}</IonCardSubtitle><span className="espacio" /><Estatus valor={r?.estatus} /></div>
                  <IonCardTitle style={{ fontSize: '1.05rem' }}>{p.proyecto}</IonCardTitle>
                </IonCardHeader>
                <IonCardContent>
                  <div className="rejilla dos" style={{ gap: 8 }}>
                    <CampoRO etiqueta="Estatus" valor={<Estatus valor={p.estatus} />} />
                    <CampoRO etiqueta="Supervisor" valor={p.supervisor} />
                    <CampoRO etiqueta="Responsable" valor={p.residente} />
                    <CampoRO etiqueta="Gerente" valor={p.gerente} />
                    <CampoRO etiqueta="Directivo" valor={p.directivo} />
                  </div>
                  {r && <><BarraAvance valor={r.avance} /><span className="tenue chica">Avance reportado: {r.avance}%</span></>}
                  {r && es(r.estatus, 'rechazado') && <IonText color="danger"><p className="chica"><b>Devuelto:</b> {r.comentarios || 'corrige y reenvía.'}</p></IonText>}
                </IonCardContent>
              </IonCard>
            )
          })}
        </div>
      )}
    </Pagina>
  )
}
