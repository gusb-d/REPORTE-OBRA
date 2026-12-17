// Visor de los "Datos adjuntos" con Office Online + acciones de edición para aprobador/administrador.
import { useEffect, useRef, useState } from 'react'
import { IonButton, IonIcon, IonSelect, IonSelectOption, IonText } from '@ionic/react'
import { downloadOutline, openOutline, createOutline, cloudUploadOutline } from 'ionicons/icons'
import { listarAdjuntos, descargarAdjunto, urlOffice, urlPowerPointEscritorio } from '../repos/adjuntosRepo'
import { reemplazarArchivo } from '../services/flujoReportes'
import { permisos, useSesion } from '../services/sesion'
import { aviso, avisoError } from '../services/ui'
import { Cargando } from './Comunes'
import type { Adjunto, Reporte } from '../repos/modelos'

export default function VisorPpt({ reporte, alCambiar }: { reporte: Reporte; alCambiar?: () => void }) {
  const puede = permisos(useSesion())
  const [adjuntos, setAdjuntos] = useState<Adjunto[]>([])
  const [elegido, setElegido] = useState<Adjunto | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [subiendo, setSubiendo] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)

  async function cargar() {
    setCargando(true)
    setError('')
    try {
      const lista = await listarAdjuntos(reporte.id)
      setAdjuntos(lista)
      setElegido(lista[0] || null) // el más reciente
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setCargando(false)
    }
  }
  useEffect(() => { cargar() }, [reporte.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function subirCorregido(archivo?: File) {
    if (!archivo) return
    setSubiendo(true)
    try {
      await reemplazarArchivo(reporte, archivo)
      aviso('Versión corregida guardada.')
      await cargar()
      alCambiar?.()
    } catch (e) {
      avisoError(e)
    } finally {
      setSubiendo(false)
      if (entrada.current) entrada.current.value = ''
    }
  }

  if (cargando) return <Cargando />
  if (error) return <IonText color="danger"><p>No se pudieron leer los adjuntos: {error}</p></IonText>
  if (!elegido) return <p className="tenue">Este reporte no tiene archivo adjunto.</p>

  return (
    <div>
      <div className="fila" style={{ marginBottom: 8 }}>
        {adjuntos.length > 1 ? (
          <IonSelect label="Versión" labelPlacement="stacked" interface="popover" value={elegido.nombre}
            onIonChange={(e) => setElegido(adjuntos.find((a) => a.nombre === e.detail.value) || null)} style={{ maxWidth: 360 }}>
            {adjuntos.map((a, i) => <IonSelectOption key={a.nombre} value={a.nombre}>{i === 0 ? '(reciente) ' : ''}{a.nombre}</IonSelectOption>)}
          </IonSelect>
        ) : <span className="tenue chica">{elegido.nombre}</span>}
        <span className="espacio" />
        <IonButton size="small" fill="outline" href={urlOffice(elegido, 'view')} target="_blank">
          <IonIcon slot="start" icon={openOutline} />Abrir
        </IonButton>
        <IonButton size="small" fill="outline" onClick={() => descargarAdjunto(reporte.id, elegido.nombre).catch(avisoError)}>
          <IonIcon slot="start" icon={downloadOutline} />Descargar
        </IonButton>
        {puede.editarArchivos && (
          <>
            <IonButton size="small" fill="outline" href={urlPowerPointEscritorio(elegido)}>
              <IonIcon slot="start" icon={createOutline} />Editar en PowerPoint
            </IonButton>
            <IonButton size="small" disabled={subiendo} onClick={() => entrada.current?.click()}>
              <IonIcon slot="start" icon={cloudUploadOutline} />{subiendo ? 'Subiendo…' : 'Subir versión corregida'}
            </IonButton>
            <input ref={entrada} type="file" accept=".pptx" hidden onChange={(e) => subirCorregido(e.target.files?.[0])} />
          </>
        )}
      </div>
      <iframe key={elegido.url} src={urlOffice(elegido, 'embedview')} className="visor" title="Vista previa" allowFullScreen />
      <p className="tenue chica">
        Si la vista previa no carga, usa "Abrir".
        {puede.editarArchivos && ' Para editar: "Editar en PowerPoint" abre tu PowerPoint de escritorio; guarda una copia en tu equipo y súbela con "Subir versión corregida".'}
      </p>
    </div>
  )
}
