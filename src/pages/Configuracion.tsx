// Administrador: panel de configuración. Cambia buzón, aprobadores, perfiles, días, carpetas
// y seguridad sin tocar el código. Los valores se guardan en la lista CONFIG_APP de SharePoint.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  IonButton, IonIcon, IonSegment, IonSegmentButton, IonLabel, IonInput, IonToggle, IonCheckbox, IonChip,
  IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent, IonNote, useIonAlert
} from '@ionic/react'
import {
  saveOutline, refreshOutline, settingsOutline, mailOutline, peopleOutline, calendarOutline, folderOpenOutline,
  shieldCheckmarkOutline, addCircleOutline, closeCircle, trashOutline, checkmarkCircle, alertCircle, arrowUndoOutline
} from 'ionicons/icons'
import config from '../config.js'
import Pagina from '../components/Pagina'
import SelectorUsuario from '../components/SelectorUsuario'
import { Vacio } from '../components/Comunes'
import {
  PERFILES, nombreLista, nombreGrupoAdmins, estadoConfig, cargarConfiguracion, ajustesActuales, ajustesDeArchivo,
  validarAjustes, guardarAjustes, guardarAsignaciones, crearLista,
  type Ajustes, type Asignacion, type Perfil, type EstadoConfig
} from '../services/configuracion'
import { grupoAdmins, miembrosGrupo, asegurarGrupoAdmins, agregarMiembro, permisosLista, protegerLista, sincronizarAdmins, type Miembro, type Asignado } from '../services/permisosSitio'
import { cargarUsuarios } from '../repos/usuariosRepo'
import { useSesion } from '../services/sesion'
import { aviso, avisoError } from '../services/ui'
import type { Usuario } from '../repos/modelos'

type Pestana = 'general' | 'avisos' | 'perfiles' | 'reglas' | 'archivos' | 'seguridad'
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const ESTATUS_REPORTE = Object.entries(config.valores.reporte as Record<string, string>)
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const fecha = (iso?: string) => (iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '')
const admins = (l: Asignacion[]) => l.filter((a) => a.perfiles.includes('administrador')).map((a) => a.correo)

// ---------------- Piezas de formulario ----------------
function Seccion({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: ReactNode }) {
  return (
    <IonCard>
      <IonCardHeader><IonCardTitle style={{ fontSize: '1.05rem' }}>{titulo}</IonCardTitle>{ayuda && <IonCardSubtitle style={{ textTransform: 'none' }}>{ayuda}</IonCardSubtitle>}</IonCardHeader>
      <IonCardContent>{children}</IonCardContent>
    </IonCard>
  )
}

function Texto({ etiqueta, valor, alCambiar, ayuda, tipo = 'text', placeholder }: { etiqueta: string; valor?: string | number; alCambiar: (v: string) => void; ayuda?: string; tipo?: 'text' | 'email' | 'url' | 'number'; placeholder?: string }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <IonInput label={etiqueta} labelPlacement="stacked" fill="outline" type={tipo} value={valor ?? ''} placeholder={placeholder}
        onIonInput={(e) => alCambiar(String(e.detail.value ?? ''))} />
      {ayuda && <IonNote className="chica">{ayuda}</IonNote>}
    </div>
  )
}

function Interruptor({ etiqueta, valor, alCambiar, ayuda }: { etiqueta: string; valor?: boolean; alCambiar: (v: boolean) => void; ayuda?: string }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <IonToggle checked={!!valor} onIonChange={(e) => alCambiar(e.detail.checked)} justify="space-between">{etiqueta}</IonToggle>
      {ayuda && <IonNote className="chica">{ayuda}</IonNote>}
    </div>
  )
}

function Opciones<T extends string | number>({ opciones, valor, alCambiar }: { opciones: { valor: T; texto: string }[]; valor?: T[]; alCambiar: (v: T[]) => void }) {
  const sel = new Set(valor || [])
  return (
    <div className="fila" style={{ marginBottom: 12 }}>
      {opciones.map((o) => (
        <IonCheckbox key={String(o.valor)} labelPlacement="end" checked={sel.has(o.valor)} style={{ marginRight: 14 }}
          onIonChange={(e) => alCambiar(opciones.map((x) => x.valor).filter((v) => (v === o.valor ? e.detail.checked : sel.has(v))))}>
          {o.texto}
        </IonCheckbox>
      ))}
    </div>
  )
}

function ListaCorreos({ valor, alCambiar }: { valor?: string[]; alCambiar: (v: string[]) => void }) {
  const [nuevo, setNuevo] = useState('')
  const lista = valor || []
  const agregar = () => {
    const c = nuevo.trim().toLowerCase()
    if (!c) return
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) return avisoError(new Error('Correo no valido'))
    if (!lista.includes(c)) alCambiar([...lista, c])
    setNuevo('')
  }
  return (
    <div style={{ marginBottom: 12 }}>
      <div>{lista.length ? lista.map((c) => (
        <IonChip key={c} onClick={() => alCambiar(lista.filter((x) => x !== c))}><IonIcon icon={mailOutline} /><IonLabel>{c}</IonLabel><IonIcon icon={closeCircle} /></IonChip>
      )) : <span className="tenue chica">Sin correos</span>}</div>
      <div className="fila">
        <IonInput fill="outline" type="email" placeholder="correo@grupomafa.com" value={nuevo} style={{ maxWidth: 320 }}
          onIonInput={(e) => setNuevo(String(e.detail.value ?? ''))} onKeyDown={(e) => { if (e.key === 'Enter') agregar() }} />
        <IonButton fill="outline" onClick={agregar}><IonIcon slot="start" icon={addCircleOutline} />Agregar</IonButton>
      </div>
    </div>
  )
}

const opcionesPerfil = PERFILES.map((p) => ({ valor: p.clave, texto: p.nombre }))

// ---------------- Pantalla ----------------
export default function Configuracion() {
  const s = useSesion()
  const [alerta] = useIonAlert()
  const [pestana, setPestana] = useState<Pestana>('general')
  const [est, setEst] = useState<EstadoConfig>(estadoConfig())
  const [base, setBase] = useState<Ajustes>(ajustesActuales())
  const [borrador, setBorrador] = useState<Ajustes>(ajustesActuales())
  const [asign, setAsign] = useState<Asignacion[]>(estadoConfig().asignaciones)
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [ocupado, setOcupado] = useState(false)

  const cambiosAjustes = !igual(base, borrador)
  const cambiosPerfiles = !igual(est.asignaciones, asign)

  async function recargar() {
    const e = await cargarConfiguracion()
    setEst(e)
    setBase(ajustesActuales())
    setBorrador(ajustesActuales())
    setAsign(e.asignaciones)
  }

  useEffect(() => { cargarUsuarios().then(setUsuarios).catch(() => setUsuarios([])) }, [])

  // Avisa si sale de la página con cambios sin guardar
  useEffect(() => {
    const fn = (e: BeforeUnloadEvent) => { if (cambiosAjustes || cambiosPerfiles) e.preventDefault() }
    window.addEventListener('beforeunload', fn)
    return () => window.removeEventListener('beforeunload', fn)
  }, [cambiosAjustes, cambiosPerfiles])

  const fijar = <K extends keyof Ajustes>(k: K, v: Ajustes[K]) => setBorrador((b) => ({ ...b, [k]: v }))
  const fijarExp = (k: string, v: unknown) => setBorrador((b) => ({ ...b, exportacion: { ...(b.exportacion || {}), [k]: v } }))
  const fijarAlm = (k: string, v: unknown) => setBorrador((b) => ({ ...b, almacenamiento: { ...(b.almacenamiento || {}), [k]: v } }))
  const problemas = useMemo(() => validarAjustes(borrador), [borrador])

  async function guardar() {
    if (problemas.length) return avisoError(new Error(problemas.join('. ')))
    setOcupado(true)
    try {
      await guardarAjustes(borrador)
      await recargar()
      aviso('Configuracion guardada. Los demas usuarios la veran al volver a abrir la app.')
    } catch (e) { avisoError(e) } finally { setOcupado(false) }
  }

  async function guardarPerfiles() {
    const antes = admins(est.asignaciones)
    const despues = admins(asign)
    const agregar = despues.filter((c) => !antes.includes(c))
    const quitar = antes.filter((c) => !despues.includes(c))
    const continuar = async () => {
      setOcupado(true)
      try {
        await guardarAsignaciones(asign)
        await recargar()
        if (agregar.length || quitar.length) {
          try {
            await sincronizarAdmins(agregar, quitar)
            aviso(`Perfiles guardados. Grupo "${nombreGrupoAdmins()}" actualizado.`)
          } catch (e) {
            avisoError(new Error(`Perfiles guardados, pero falta el permiso de SharePoint: ${(e as Error).message}. Pide a un propietario del sitio que agregue o quite a la persona del grupo "${nombreGrupoAdmins()}".`))
          }
        } else aviso('Perfiles guardados. Cada persona vera sus cambios al volver a abrir la app.')
      } catch (e) { avisoError(e) } finally { setOcupado(false) }
    }
    if (quitar.includes(s.correo)) {
      alerta({ header: 'Te quitas como Administrador', message: 'Ya no podras entrar a este panel (salvo que tengas el rol en Entra ID). ¿Continuar?', buttons: ['Cancelar', { text: 'Continuar', role: 'confirm', handler: () => { continuar() } }] })
    } else await continuar()
  }

  async function crear() {
    setOcupado(true)
    try {
      await crearLista({ correo: s.correo, nombre: s.nombre })
      await recargar()
      aviso(`Lista ${nombreLista()} creada. Ahora ve a Seguridad y protegela.`)
      setPestana('seguridad')
    } catch (e) { avisoError(e) } finally { setOcupado(false) }
  }

  const ultimo = est.elementos.ajustes
  const acciones = (
    <IonButton onClick={() => recargar().then(() => aviso('Configuracion recargada', 'info')).catch(avisoError)} title="Recargar">
      <IonIcon slot="icon-only" icon={refreshOutline} />
    </IonButton>
  )

  return (
    <Pagina titulo="Configuración" subtitulo={est.existe ? `Lista ${nombreLista()}${ultimo ? ` · cambiada ${fecha(ultimo.modificado)}${ultimo.modificadoPor ? ` por ${ultimo.modificadoPor}` : ''}` : ''}` : 'Usando los valores de config.js'} acciones={acciones}>
      {!est.existe && (
        <IonCard color="warning">
          <IonCardContent>
            <div className="fila">
              <IonIcon icon={alertCircle} style={{ fontSize: 28 }} />
              <div style={{ flex: 1, minWidth: 240 }}>
                <b>El panel aun no tiene donde guardar.</b> Crea la lista <b>{nombreLista()}</b> en SharePoint: se copian los valores actuales de config.js y quedas como Administrador.
              </div>
              <IonButton color="dark" disabled={ocupado} onClick={crear} data-tour="btn-crear-config">Crear lista</IonButton>
            </div>
          </IonCardContent>
        </IonCard>
      )}
      {est.error && <IonCard color="danger"><IonCardContent>No se pudo leer la configuracion: {est.error}</IonCardContent></IonCard>}

      <IonSegment value={pestana} onIonChange={(e) => setPestana(e.detail.value as Pestana)} scrollable data-tour="config-pestanas" style={{ marginBottom: 8 }}>
        <IonSegmentButton value="general"><IonIcon icon={settingsOutline} /><IonLabel>General</IonLabel></IonSegmentButton>
        <IonSegmentButton value="avisos"><IonIcon icon={mailOutline} /><IonLabel>Buzón y avisos</IonLabel></IonSegmentButton>
        <IonSegmentButton value="perfiles"><IonIcon icon={peopleOutline} /><IonLabel>Perfiles</IonLabel></IonSegmentButton>
        <IonSegmentButton value="reglas"><IonIcon icon={calendarOutline} /><IonLabel>Días</IonLabel></IonSegmentButton>
        <IonSegmentButton value="archivos"><IonIcon icon={folderOpenOutline} /><IonLabel>Archivos</IonLabel></IonSegmentButton>
        <IonSegmentButton value="seguridad"><IonIcon icon={shieldCheckmarkOutline} /><IonLabel>Seguridad</IonLabel></IonSegmentButton>
      </IonSegment>

      {pestana === 'general' && (
        <Seccion titulo="General">
          <Texto etiqueta="URL de la app" tipo="url" valor={borrador.urlApp} alCambiar={(v) => fijar('urlApp', v.trim())} ayuda="Enlace que va en los correos. Ejemplo: https://reportes.grupomafa.com" />
          <Texto etiqueta="Actualizacion en tiempo real (segundos)" tipo="number" valor={borrador.actualizacionSegundos} alCambiar={(v) => fijar('actualizacionSegundos', Number(v) || undefined)} ayuda="Cada cuanto se revisan cambios de estatus. Entre 15 y 3600." />
          <Texto etiqueta="Id de la lista de usuarios del sitio" valor={borrador.listaUsuariosId} alCambiar={(v) => fijar('listaUsuariosId', v.trim())} ayuda="Lo usan los recordatorios. El valor aparece en Diagnostico." />
          <IonButton fill="clear" size="small" onClick={() => setBorrador(ajustesDeArchivo())}><IonIcon slot="start" icon={arrowUndoOutline} />Poner todos los valores de config.js</IonButton>
        </Seccion>
      )}

      {pestana === 'avisos' && (
        <>
          <Seccion titulo="Buzon de Sistemas" ayuda="Remitente de los recordatorios automaticos (los manda el script de recordatorios).">
            <Texto etiqueta="Correo del buzon" tipo="email" valor={borrador.buzonSistemas} alCambiar={(v) => fijar('buzonSistemas', v.trim().toLowerCase())} />
            <IonNote className="chica">Si el servidor tiene BUZON_REMITENTE en su .env, ese valor manda. El buzon debe estar permitido en la ApplicationAccessPolicy.</IonNote>
          </Seccion>
          <Seccion titulo="Aprobadores que reciben aviso" ayuda="Reciben un correo cuando un responsable envia su reporte. Para que puedan aprobar, dales el perfil Aprobador en la pestana Perfiles.">
            <ListaCorreos valor={borrador.correosAprobadores} alCambiar={(v) => fijar('correosAprobadores', v)} />
            {(() => {
              const faltan = asign.filter((a) => a.perfiles.includes('aprobador') && !(borrador.correosAprobadores || []).includes(a.correo)).map((a) => a.correo)
              return faltan.length ? <IonButton size="small" fill="outline" onClick={() => fijar('correosAprobadores', [...(borrador.correosAprobadores || []), ...faltan])}>Agregar los {faltan.length} aprobador(es) de Perfiles</IonButton> : null
            })()}
            <Interruptor etiqueta="Avisar a los aprobadores al enviar" valor={borrador.notificarAprobadorAlEnviar} alCambiar={(v) => fijar('notificarAprobadorAlEnviar', v)} />
            <Interruptor etiqueta="Avisar al gerente del proyecto al enviar" valor={borrador.notificarGerenteAlEnviar} alCambiar={(v) => fijar('notificarGerenteAlEnviar', v)} />
          </Seccion>
        </>
      )}

      {pestana === 'perfiles' && (
        <PestanaPerfiles asign={asign} setAsign={setAsign} usuarios={usuarios} yo={s.correo} cambios={cambiosPerfiles} ocupado={ocupado || !est.existe}
          alGuardar={guardarPerfiles} alDeshacer={() => setAsign(est.asignaciones)} modificado={est.elementos.perfiles} />
      )}

      {pestana === 'reglas' && (
        <Seccion titulo="Dias" ayuda="Dias de la semana en la zona horaria de la empresa.">
          <div className="campo-ro"><span className="etiqueta">Dias en que se puede enviar el reporte</span></div>
          <Opciones opciones={DIAS.map((t, i) => ({ valor: i, texto: t }))} valor={borrador.diasEnvio} alCambiar={(v) => fijar('diasEnvio', v)} />
          <div className="campo-ro"><span className="etiqueta">Dias con recordatorio por correo</span></div>
          <Opciones opciones={DIAS.map((t, i) => ({ valor: i, texto: t }))} valor={borrador.diasRecordatorio} alCambiar={(v) => fijar('diasRecordatorio', v)} />
          <IonNote className="chica">Las horas de los recordatorios se definen en el servidor (tarea programada).</IonNote>
        </Seccion>
      )}

      {pestana === 'archivos' && (
        <>
          <Seccion titulo="Almacenamiento ordenado" ayuda="<raiz>/<AÑO>/<CLIENTE>/<SEGMENTO_PROYECTO>/<RESPONSABLE>/">
            <Interruptor etiqueta="Activo" valor={borrador.almacenamiento?.activo} alCambiar={(v) => fijarAlm('activo', v)} />
            <Texto etiqueta="Link de la carpeta raiz" tipo="url" valor={borrador.almacenamiento?.urlRaiz} alCambiar={(v) => fijarAlm('urlRaiz', v.trim())} ayuda="Copialo de la barra del navegador en SharePoint." />
            <Interruptor etiqueta="Guardar el PowerPoint al aprobar o finalizar" valor={borrador.almacenamiento?.guardarAlAprobar !== false} alCambiar={(v) => fijarAlm('guardarAlAprobar', v)} />
            <Interruptor etiqueta="Guardar aqui los PDF exportados" valor={borrador.almacenamiento?.pdfEnAlmacen !== false} alCambiar={(v) => fijarAlm('pdfEnAlmacen', v)} />
            <div className="campo-ro"><span className="etiqueta">Perfiles que guardan manualmente</span></div>
            <Opciones opciones={opcionesPerfil} valor={borrador.almacenamiento?.perfiles} alCambiar={(v) => fijarAlm('perfiles', v)} />
          </Seccion>
          <Seccion titulo="Exportacion a PDF" ayuda="Se usa cuando el almacenamiento no guarda los PDF.">
            <Texto etiqueta="Link de la carpeta de PDF (opcional)" tipo="url" valor={borrador.exportacion?.urlCarpeta} alCambiar={(v) => fijarExp('urlCarpeta', v.trim())} ayuda="Si lo llenas, se ignoran biblioteca y carpeta." />
            <Texto etiqueta="Biblioteca" valor={borrador.exportacion?.biblioteca} alCambiar={(v) => fijarExp('biblioteca', v.trim())} ayuda="Vacio = la biblioteca principal del sitio." />
            <Texto etiqueta="Carpeta" valor={borrador.exportacion?.carpeta} alCambiar={(v) => fijarExp('carpeta', v.trim())} ayuda="Sin acentos, espacios ni caracteres especiales." />
            <div className="campo-ro"><span className="etiqueta">Estatus que se pueden exportar</span></div>
            <Opciones opciones={ESTATUS_REPORTE.map(([k, t]) => ({ valor: k, texto: t }))} valor={borrador.exportacion?.estatus} alCambiar={(v) => fijarExp('estatus', v)} />
            <div className="campo-ro"><span className="etiqueta">Perfiles que exportan PDF</span></div>
            <Opciones opciones={opcionesPerfil} valor={borrador.exportacion?.perfiles} alCambiar={(v) => fijarExp('perfiles', v)} />
          </Seccion>
        </>
      )}

      {pestana === 'seguridad' && <PestanaSeguridad existe={est.existe} rolesEntra={s.rolesEntra} rolesPanel={s.rolesPanel} />}

      {pestana !== 'perfiles' && pestana !== 'seguridad' && (cambiosAjustes || problemas.length > 0) && (
        <div className="barra-guardar">
          <span className="espacio">{problemas.length ? <span style={{ color: 'var(--ion-color-danger)' }}>{problemas[0]}</span> : 'Tienes cambios sin guardar'}</span>
          <IonButton fill="clear" onClick={() => setBorrador(base)} disabled={ocupado}>Deshacer</IonButton>
          <IonButton onClick={guardar} disabled={ocupado || !est.existe || problemas.length > 0} data-tour="btn-guardar-config">
            <IonIcon slot="start" icon={saveOutline} />{ocupado ? 'Guardando…' : 'Guardar'}
          </IonButton>
        </div>
      )}
    </Pagina>
  )
}

// ---------------- Perfiles ----------------
function PestanaPerfiles({ asign, setAsign, usuarios, yo, cambios, ocupado, alGuardar, alDeshacer, modificado }: {
  asign: Asignacion[]; setAsign: (f: (a: Asignacion[]) => Asignacion[]) => void; usuarios: Usuario[]; yo: string; cambios: boolean; ocupado: boolean
  alGuardar: () => void; alDeshacer: () => void; modificado?: { modificado: string; modificadoPor: string }
}) {
  const [texto, setTexto] = useState('')
  const [persona, setPersona] = useState<Usuario | null>(null)
  const [correo, setCorreo] = useState('')

  const agregar = (c: string, nombre: string) => {
    const limpio = c.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpio)) return avisoError(new Error('Correo no valido'))
    setAsign((l) => (l.some((a) => a.correo === limpio) ? l : [...l, { correo: limpio, nombre: nombre || limpio, perfiles: [] }]))
    setPersona(null)
    setCorreo('')
  }
  const alternar = (c: string, p: Perfil, si: boolean) =>
    setAsign((l) => l.map((a) => (a.correo === c ? { ...a, perfiles: si ? [...new Set([...a.perfiles, p])] : a.perfiles.filter((x) => x !== p) } : a)))
  const quitar = (c: string) => setAsign((l) => l.filter((a) => a.correo !== c))

  const filtrados = asign.filter((a) => !texto || `${a.nombre} ${a.correo}`.toLowerCase().includes(texto.toLowerCase()))

  return (
    <>
      <Seccion titulo="Personas y perfiles" ayuda={`Se suman a los roles de Entra ID. Los Administradores entran al grupo "${nombreGrupoAdmins()}" de SharePoint, que es el unico que puede guardar esta configuracion.${modificado ? ` Ultimo cambio: ${fecha(modificado.modificado)} ${modificado.modificadoPor}` : ''}`}>
        <div className="rejilla dos" style={{ marginBottom: 8 }}>
          <SelectorUsuario etiqueta="Agregar persona del sitio" usuarios={usuarios} valor={persona} alCambiar={(u) => { setPersona(u); if (u) agregar(u.email || u.upn, u.nombre) }} />
          <div>
            <div className="campo-ro"><span className="etiqueta">O agregar por correo</span></div>
            <div className="fila">
              <IonInput fill="outline" type="email" placeholder="correo@grupomafa.com" value={correo} style={{ maxWidth: 280 }}
                onIonInput={(e) => setCorreo(String(e.detail.value ?? ''))} onKeyDown={(e) => { if (e.key === 'Enter') agregar(correo, '') }} />
              <IonButton fill="outline" onClick={() => agregar(correo, '')}><IonIcon slot="start" icon={addCircleOutline} />Agregar</IonButton>
            </div>
          </div>
        </div>
        <IonInput fill="outline" placeholder="Buscar en la lista" value={texto} onIonInput={(e) => setTexto(String(e.detail.value ?? ''))} style={{ maxWidth: 340, marginBottom: 8 }} />
        {!filtrados.length ? <Vacio texto="Nadie con perfiles asignados desde el panel." icono={peopleOutline} /> : (
          <div className="tabla-scroll">
            <table className="tabla" data-tour="tabla-perfiles">
              <thead><tr><th>Persona</th>{PERFILES.map((p) => <th key={p.clave} title={p.descripcion} style={{ textAlign: 'center' }}>{p.nombre}</th>)}<th></th></tr></thead>
              <tbody>
                {filtrados.map((a) => (
                  <tr key={a.correo}>
                    <td data-etiqueta="Persona"><b>{a.nombre}</b>{a.correo === yo && <IonNote> (tu)</IonNote>}<div className="tenue chica">{a.correo}</div>{!a.perfiles.length && <div className="chica" style={{ color: 'var(--ion-color-danger)' }}>Sin perfiles: se quita al guardar</div>}</td>
                    {PERFILES.map((p) => (
                      <td key={p.clave} data-etiqueta={p.nombre} style={{ textAlign: 'center' }}>
                        <IonCheckbox checked={a.perfiles.includes(p.clave)} aria-label={`${p.nombre} de ${a.nombre}`} onIonChange={(e) => alternar(a.correo, p.clave, e.detail.checked)} />
                      </td>
                    ))}
                    <td><IonButton fill="clear" color="danger" size="small" onClick={() => quitar(a.correo)} title="Quitar"><IonIcon slot="icon-only" icon={trashOutline} /></IonButton></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="tenue chica">El perfil Responsable de obra solo ve los proyectos donde esta asignado (pantalla Asignacion). Cada persona ve sus cambios al volver a abrir la app.</p>
      </Seccion>
      {cambios && (
        <div className="barra-guardar">
          <span className="espacio">Tienes cambios sin guardar en perfiles</span>
          <IonButton fill="clear" onClick={alDeshacer} disabled={ocupado}>Deshacer</IonButton>
          <IonButton onClick={alGuardar} disabled={ocupado}><IonIcon slot="start" icon={saveOutline} />Guardar perfiles</IonButton>
        </div>
      )}
    </>
  )
}

// ---------------- Seguridad ----------------
function Estado({ ok, children }: { ok: boolean; children: ReactNode }) {
  return <div className="fila" style={{ marginBottom: 6 }}><IonIcon icon={ok ? checkmarkCircle : alertCircle} color={ok ? 'success' : 'warning'} /><span>{children}</span></div>
}

function PestanaSeguridad({ existe, rolesEntra, rolesPanel }: { existe: boolean; rolesEntra: string[]; rolesPanel: string[] }) {
  const s = useSesion()
  const [revisado, setRevisado] = useState(false)
  const [grupo, setGrupo] = useState<{ Id: number; Title: string } | null>(null)
  const [miembros, setMiembros] = useState<Miembro[]>([])
  const [perm, setPerm] = useState<{ unicos: boolean; asignados: Asignado[] } | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [pasos, setPasos] = useState<string[]>([])

  async function revisar() {
    setOcupado(true)
    setError('')
    try {
      const g = await grupoAdmins()
      setGrupo(g)
      setMiembros(g ? await miembrosGrupo(g.Id) : [])
      setPerm(existe ? await permisosLista() : null)
      setRevisado(true)
    } catch (e) { setError((e as Error).message) } finally { setOcupado(false) }
  }

  async function proteger() {
    setOcupado(true)
    try {
      const g = await asegurarGrupoAdmins()
      if (!(await miembrosGrupo(g.Id)).some((m) => m.Email === s.correo)) await agregarMiembro(g.Id, s.correo)
      setPasos(await protegerLista())
      aviso('Lista protegida: solo el grupo de administradores puede editarla.')
      await revisar()
    } catch (e) { avisoError(e) } finally { setOcupado(false) }
  }

  const sinProteger = perm && (!perm.unicos || perm.asignados.some((a) => a.nombre !== grupo?.Title && a.permisos.some((p) => !/leer|read|control total|full control/i.test(p))))

  return (
    <>
      <Seccion titulo="Como se protege la configuracion" ayuda="La app no puede impedir por si sola que alguien edite una lista: lo hace SharePoint.">
        <ol className="chica" style={{ paddingLeft: 18, lineHeight: 1.6 }}>
          <li>La lista <b>{nombreLista()}</b> deja de heredar permisos del sitio.</li>
          <li>El grupo <b>{nombreGrupoAdmins()}</b> puede editarla. Los propietarios del sitio (Sistemas) conservan control total.</li>
          <li>Todos los demas solo pueden leerla (la app necesita leerla para aplicar los ajustes).</li>
          <li>Al dar o quitar el perfil Administrador en Perfiles, la persona entra o sale del grupo.</li>
        </ol>
        <IonNote className="chica">Revisar y proteger piden el permiso AllSites.FullControl de SharePoint (con consentimiento de administrador en Entra ID) y ser propietario del sitio. La primera vez te pedira iniciar sesion de nuevo.</IonNote>
        <div className="fila" style={{ marginTop: 12 }}>
          <IonButton fill="outline" onClick={revisar} disabled={ocupado}><IonIcon slot="start" icon={refreshOutline} />Revisar</IonButton>
          <IonButton onClick={proteger} disabled={ocupado || !existe} data-tour="btn-proteger"><IonIcon slot="start" icon={shieldCheckmarkOutline} />Proteger lista</IonButton>
        </div>
        {error && <p style={{ color: 'var(--ion-color-danger)' }}>{error}</p>}
        {pasos.length > 0 && <ul className="chica">{pasos.map((p) => <li key={p}>{p}</li>)}</ul>}
      </Seccion>

      {revisado && (
        <Seccion titulo="Estado">
          <Estado ok={existe}>Lista {nombreLista()}: {existe ? 'existe' : 'no existe (creala arriba)'}</Estado>
          <Estado ok={!!grupo}>Grupo {nombreGrupoAdmins()}: {grupo ? `${miembros.length} miembro(s)` : 'no existe (Proteger lista lo crea)'}</Estado>
          {perm && <Estado ok={!sinProteger}>{sinProteger ? 'Hay quien puede editar la lista fuera del grupo: usa Proteger lista' : 'Solo el grupo y los propietarios pueden editar'}</Estado>}
          {miembros.length > 0 && <>
            <div className="campo-ro" style={{ marginTop: 10 }}><span className="etiqueta">Miembros del grupo</span></div>
            <div>{miembros.map((m) => <IonChip key={m.Id}><IonLabel>{m.Title}</IonLabel></IonChip>)}</div>
          </>}
          {perm && <>
            <div className="campo-ro" style={{ marginTop: 10 }}><span className="etiqueta">Quien tiene acceso a la lista</span></div>
            <table className="tabla"><thead><tr><th>Nombre</th><th>Tipo</th><th>Permiso</th></tr></thead>
              <tbody>{perm.asignados.map((a) => <tr key={a.principalId}><td>{a.nombre}</td><td>{a.tipo}</td><td>{a.permisos.join(', ')}</td></tr>)}</tbody>
            </table>
          </>}
        </Seccion>
      )}

      <Seccion titulo="Tu acceso">
        <p className="chica">Roles en Entra ID: <b>{rolesEntra.join(', ') || 'ninguno'}</b></p>
        <p className="chica">Perfiles en este panel: <b>{rolesPanel.map((r) => PERFILES.find((p) => p.clave === r)?.nombre || r).join(', ') || 'ninguno'}</b></p>
        <IonNote className="chica">Por defecto administran quienes tienen el rol Administrador en Entra ID (Sistemas). Para agregar mas administradores, dales el perfil Administrador en la pestana Perfiles.</IonNote>
      </Seccion>
    </>
  )
}
