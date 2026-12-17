// Administrador: asigna responsable de obra y/o gerente a uno o varios proyectos.
import { useMemo, useState } from 'react'
import { IonButton, IonIcon, IonSearchbar, IonSelect, IonSelectOption, IonCheckbox, IonModal, IonHeader, IonToolbar, IonTitle, IonButtons, IonContent } from '@ionic/react'
import { peopleOutline, closeOutline, refreshOutline } from 'ionicons/icons'
import config from '../config.js'
import Pagina from '../components/Pagina'
import Estatus from '../components/Estatus'
import SelectorUsuario from '../components/SelectorUsuario'
import { Vacio, Cargando } from '../components/Comunes'
import { useCargar } from '../hooks/useCargar'
import { listarProyectos } from '../repos/proyectosRepo'
import { cargarUsuarios } from '../repos/usuariosRepo'
import { asignarProyectos } from '../services/flujoProyectos'
import { aviso, avisoError } from '../services/ui'
import type { Usuario } from '../repos/modelos'
import { normEstatus } from '../utils/estatus'

export default function Asignacion() {
  const { datos, cargando, recargar } = useCargar(async (forzar) => ({ proyectos: await listarProyectos(forzar), usuarios: await cargarUsuarios(forzar) }))
  const [texto, setTexto] = useState('')
  const [estatus, setEstatus] = useState<string>(config.valores.proyectoEnEjecucion)
  const [sel, setSel] = useState<Set<number>>(new Set())

  const filtrados = useMemo(() => {
    const t = texto.toLowerCase()
    return (datos?.proyectos || []).filter((p) => (!estatus || p.estatus === normEstatus(estatus)) && (!t || `${p.segmento} ${p.proyecto} ${p.residente} ${p.gerente}`.toLowerCase().includes(t)))
  }, [datos, texto, estatus])
  const todos = filtrados.length > 0 && filtrados.every((p) => sel.has(p.id))

  const alternar = (id: number) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const alternarTodos = () => setSel(todos ? new Set() : new Set(filtrados.map((p) => p.id)))

  // Modal
  const [abierto, setAbierto] = useState(false)
  const [residente, setResidente] = useState<Usuario | null>(null)
  const [gerente, setGerente] = useState<Usuario | null>(null)
  const [guardando, setGuardando] = useState(false)

  function abrir(id?: number) {
    if (id) setSel(new Set([id]))
    setResidente(null)
    setGerente(null)
    setAbierto(true)
  }

  async function guardar() {
    if (!residente && !gerente) return avisoError(new Error('Elige al menos un responsable o un gerente.'))
    setGuardando(true)
    try {
      const elegidos = (datos?.proyectos || []).filter((p) => sel.has(p.id))
      const errores = await asignarProyectos(elegidos, { residenteId: residente?.id, gerenteId: gerente?.id })
      if (errores.length) avisoError(new Error('Algunos no se guardaron: ' + errores.join('; ')))
      else aviso(`${elegidos.length} proyecto(s) actualizado(s).`)
      setAbierto(false)
      setSel(new Set())
      await recargar()
    } catch (e) { avisoError(e) } finally { setGuardando(false) }
  }

  return (
    <Pagina titulo="Asignación" subtitulo="Responsable de obra y gerente por proyecto" cargando={cargando} alRefrescar={() => recargar()}
      acciones={<IonButton onClick={() => recargar()}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <div className="fila" style={{ marginBottom: 8 }}>
        <IonSearchbar value={texto} onIonInput={(e) => setTexto(e.detail.value || '')} placeholder="Segmento, proyecto o persona" style={{ maxWidth: 340 }} />
        <IonSelect label="Estatus" labelPlacement="stacked" interface="popover" value={estatus} onIonChange={(e) => setEstatus(e.detail.value)} style={{ width: 190 }}>
          <IonSelectOption value="">Todos</IonSelectOption>
          {config.valores.estatusProyecto.map((e: string) => <IonSelectOption key={e} value={e}>{e}</IonSelectOption>)}
        </IonSelect>
        <span className="espacio" />
        <IonButton disabled={!sel.size} onClick={() => abrir()} data-tour="btn-asignar"><IonIcon slot="start" icon={peopleOutline} />Asignar a {sel.size}</IonButton>
      </div>

      {!datos ? <Cargando /> : !filtrados.length ? <Vacio texto="Sin proyectos con esos filtros." /> : (
        <table className="tabla">
          <thead><tr>
            <th style={{ width: 40 }}><IonCheckbox checked={todos} onIonChange={alternarTodos} aria-label="Todos" /></th>
            <th>Segmento</th><th>Proyecto</th><th>Responsable</th><th>Gerente</th><th>Supervisor</th><th>Estatus</th><th></th>
          </tr></thead>
          <tbody>
            {filtrados.map((p) => (
              <tr key={p.id}>
                <td><IonCheckbox checked={sel.has(p.id)} onIonChange={() => alternar(p.id)} aria-label={`Seleccionar ${p.segmento}`} /></td>
                <td data-etiqueta="Segmento"><b>{p.segmento}</b></td>
                <td data-etiqueta="Proyecto">{p.proyecto}</td>
                <td data-etiqueta="Responsable">{p.residente || '-'}</td>
                <td data-etiqueta="Gerente">{p.gerente || '-'}</td>
                <td data-etiqueta="Supervisor">{p.supervisor || '-'}</td>
                <td data-etiqueta="Estatus"><Estatus valor={p.estatus} /></td>
                <td><IonButton size="small" fill="outline" onClick={() => abrir(p.id)}>Asignar</IonButton></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <IonModal isOpen={abierto} onDidDismiss={() => !guardando && setAbierto(false)}>
        <IonHeader><IonToolbar color="primary">
          <IonTitle>Asignar {sel.size} proyecto(s)</IonTitle>
          <IonButtons slot="end"><IonButton onClick={() => setAbierto(false)}><IonIcon icon={closeOutline} /></IonButton></IonButtons>
        </IonToolbar></IonHeader>
        <IonContent className="ion-padding">
          <p className="tenue">Deja vacío lo que no quieras cambiar. Se avisa por correo al nuevo responsable, al anterior y al gerente.</p>
          <SelectorUsuario etiqueta="Responsable de obra" usuarios={datos?.usuarios || []} valor={residente} alCambiar={setResidente} />
          <SelectorUsuario etiqueta="Gerente" usuarios={datos?.usuarios || []} valor={gerente} alCambiar={setGerente} />
          <p className="tenue chica">Solo aparecen personas con acceso al sitio de SharePoint.</p>
          <IonButton expand="block" disabled={guardando || (!residente && !gerente)} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</IonButton>
        </IonContent>
      </IonModal>
    </Pagina>
  )
}
