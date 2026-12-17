// Administrador: verifica que config.js coincida con SharePoint y crea columnas faltantes.
import { useEffect, useState } from 'react'
import { IonButton, IonIcon, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonAccordion, IonAccordionGroup, IonItem, IonLabel, useIonAlert } from '@ionic/react'
import { checkmarkCircle, closeCircle, refreshOutline, addCircleOutline, copyOutline } from 'ionicons/icons'
import config from '../config.js'
import Pagina from '../components/Pagina'
import { siteId, rutaLista, columnasLista, olvidarColumnas, graph, type Columna } from '../services/graph'
import { sp } from '../services/sharepoint'
import { destinoPdf, descripcionDestino } from '../services/exportacion'
import { almacenActivo, raizAlmacen } from '../services/almacenamiento'
import { SCOPES_ADMIN, rolesDeCuenta } from '../auth/msal'
import { cargarUsuarios, idListaUsuarios } from '../repos/usuariosRepo'
import { useSesion } from '../services/sesion'
import { aviso, avisoError } from '../services/ui'
import { sitio } from '../utils/sitio'

const TIPOS = ['text', 'number', 'choice', 'dateTime', 'personOrGroup', 'lookup', 'boolean', 'currency', 'calculated', 'hyperlinkOrPicture']
const tipoDe = (c: Columna) => TIPOS.find((t) => c[t]) || '-'
const V = config.valores as Record<string, unknown>
const DEFINICIONES: Record<string, object> = {
  texto: { text: {} },
  notas: { text: { allowMultipleLines: true, linesForEditing: 6, textType: 'plain' } },
  numero: { number: {} },
  sino: { boolean: {} },
  opcionSiNo: { choice: { choices: [V.eliminadoSi || 'SI', V.eliminadoNo || 'NO'], displayAs: 'dropDownMenu', allowTextEntry: false }, defaultValue: { value: V.eliminadoNo || 'NO' } }
}

interface Paso { nombre: string; ok: boolean; detalle: string }
interface PorCrear { interno: string; tipo: string; indice: boolean }
interface InfoLista { clave: string; nombre: string; url: string; configuradas: { clave: string; interno: string; ok: boolean; visible: string; tipo: string }[]; todas: { visible: string; interno: string; tipo: string; indexada: boolean }[]; porCrear: PorCrear[] }

export default function Diagnostico() {
  const s = useSesion()
  const [alerta] = useIonAlert()
  const [pasos, setPasos] = useState<Paso[]>([])
  const [listas, setListas] = useState<InfoLista[]>([])
  const [corriendo, setCorriendo] = useState(false)

  async function correr() {
    setCorriendo(true)
    const p: Paso[] = []
    const ls: InfoLista[] = []
    const paso = (nombre: string, ok: boolean, detalle = '') => { p.push({ nombre, ok, detalle }); setPasos([...p]) }

    const roles = rolesDeCuenta(s.cuenta)
    paso('Roles en el token (Entra ID)', roles.length > 0, roles.join(', ') || 'Ninguno: asigna roles en Aplicaciones empresariales')
    try {
      const id = await siteId()
      paso('Sitio de SharePoint', true, `${sitio().url} (${id.split(',')[1] || id})`)
    } catch (e) {
      paso('Sitio de SharePoint', false, (e as Error).message)
      setCorriendo(false)
      return
    }

    for (const [clave, def] of Object.entries(config.listas) as [string, { nombre: string; campos: Record<string, string>; crear?: Record<string, string> }][]) {
      try {
        olvidarColumnas(def.nombre)
        const lista = await graph<{ webUrl: string }>(await rutaLista(def.nombre))
        const cols = await columnasLista(def.nombre)
        const configuradas = Object.entries(def.campos).map(([k, interno]) => ({ clave: k, interno, ok: !!cols[interno], visible: cols[interno]?.displayName || '', tipo: cols[interno] ? tipoDe(cols[interno]) : '' }))
        const todas = Object.values(cols).filter((c) => !c.name.startsWith('_') && (!c.readOnly || ['Title', 'Created', 'Modified'].includes(c.name)))
          .map((c) => ({ visible: c.displayName, interno: c.name, tipo: tipoDe(c), indexada: !!c.indexed }))
        const porCrear = Object.entries(def.crear || {}).filter(([k]) => def.campos[k] && !cols[def.campos[k]])
          .map(([k, t]) => ({ interno: def.campos[k], tipo: t.split(':')[0], indice: t.includes(':indice') }))
        const faltan = configuradas.filter((c) => !c.ok)
        paso(`Lista ${def.nombre}`, !faltan.length, faltan.length ? `No encontradas: ${faltan.map((f) => f.interno).join(', ')}` : `${configuradas.length} columnas OK`)
        ls.push({ clave, nombre: def.nombre, url: lista.webUrl, configuradas, todas, porCrear })
        setListas([...ls])
      } catch (e) {
        paso(`Lista ${def.nombre}`, false, (e as Error).message)
      }
    }

    try { const w = await sp<{ Title: string }>('/web?$select=Title'); paso('SharePoint REST (adjuntos y usuarios)', true, w.Title) }
    catch (e) { paso('SharePoint REST (adjuntos y usuarios)', false, `${(e as Error).message} - revisa el permiso AllSites.Write`) }
    try { paso('Usuarios del sitio', true, `${(await cargarUsuarios(true)).length} usuarios`) } catch (e) { paso('Usuarios del sitio', false, (e as Error).message) }
    try { const l = await idListaUsuarios(); paso('Lista de usuarios (recordatorios)', true, `listaUsuariosId: '${l.id}' (${l.titulo})`) } catch (e) { paso('Lista de usuarios (recordatorios)', false, (e as Error).message) }
    paso('Tu usuario en el sitio', !!s.usuario, s.usuario ? `Id ${s.usuario.id} · ${s.usuario.email}` : s.correo)
    if (almacenActivo()) {
      try { const d = await raizAlmacen(); paso('Almacenamiento (raíz)', true, d.webUrl || '') } catch (e) { paso('Almacenamiento (raíz)', false, `${(e as Error).message} - revisa almacenamiento.urlRaiz en config.js`) }
    } else paso('Almacenamiento (raíz)', true, 'Desactivado en config.js')
    try { const d = await destinoPdf(); paso('Destino de los PDF', true, d.webUrl || descripcionDestino()) } catch (e) { paso('Destino de los PDF', false, `${(e as Error).message} - revisa exportacion.urlCarpeta / biblioteca en config.js`) }
    setCorriendo(false)
  }

  useEffect(() => { correr() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function crear(l: InfoLista) {
    alerta({
      header: 'Crear columnas', message: `En ${l.nombre}: ${l.porCrear.map((c) => c.interno).join(', ')}`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, {
        text: 'Crear', handler: async () => {
          try {
            const ruta = await rutaLista(l.nombre)
            for (const c of l.porCrear) {
              await graph(`${ruta}/columns`, { method: 'POST', scopes: SCOPES_ADMIN, body: { name: c.interno, displayName: c.interno, ...(c.indice ? { indexed: true } : {}), ...DEFINICIONES[c.tipo] } })
            }
            aviso('Columnas creadas.')
            await correr()
          } catch (e) { avisoError(e) }
        }
      }]
    })
  }

  return (
    <Pagina titulo="Diagnóstico" subtitulo="Verifica que config.js coincida con SharePoint" cargando={corriendo}
      acciones={<IonButton disabled={corriendo} onClick={correr}><IonIcon slot="icon-only" icon={refreshOutline} /></IonButton>}>
      <table className="tabla" style={{ marginBottom: 16 }}>
        <tbody>
          {pasos.map((x) => (
            <tr key={x.nombre}>
              <td style={{ width: 40 }}><IonIcon icon={x.ok ? checkmarkCircle : closeCircle} color={x.ok ? 'success' : 'danger'} style={{ fontSize: 22 }} /></td>
              <td data-etiqueta="Revisión"><b>{x.nombre}</b></td>
              <td data-etiqueta="Detalle" className="tenue" style={{ wordBreak: 'break-all' }}>{x.detalle}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {listas.map((l) => (
        <IonCard key={l.clave} style={{ margin: '0 0 12px' }}>
          <IonCardHeader>
            <div className="fila">
              <IonCardTitle style={{ fontSize: '1.05rem' }}>{l.nombre}</IonCardTitle>
              <a href={l.url} target="_blank" rel="noreferrer" className="chica">abrir</a>
              <span className="espacio" />
              {l.porCrear.length > 0 && <IonButton size="small" onClick={() => crear(l)}><IonIcon slot="start" icon={addCircleOutline} />Crear {l.porCrear.map((c) => c.interno).join(', ')}</IonButton>}
            </div>
          </IonCardHeader>
          <IonCardContent>
            <table className="tabla">
              <thead><tr><th></th><th>Clave</th><th>Nombre interno en config</th><th>Encabezado</th><th>Tipo</th></tr></thead>
              <tbody>
                {l.configuradas.map((c) => (
                  <tr key={c.clave}>
                    <td><IonIcon icon={c.ok ? checkmarkCircle : closeCircle} color={c.ok ? 'success' : 'danger'} /></td>
                    <td data-etiqueta="Clave">{c.clave}</td>
                    <td data-etiqueta="Interno"><code>{c.interno}</code></td>
                    <td data-etiqueta="Encabezado">{c.visible || 'NO EXISTE'}</td>
                    <td data-etiqueta="Tipo">{c.tipo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <IonAccordionGroup>
              <IonAccordion value="todas">
                <IonItem slot="header"><IonLabel>Todas las columnas (para copiar nombres internos)</IonLabel></IonItem>
                <div slot="content">
                  <table className="tabla">
                    <thead><tr><th>Encabezado</th><th>Nombre interno</th><th>Tipo</th><th>Indexada</th><th></th></tr></thead>
                    <tbody>
                      {l.todas.map((c) => (
                        <tr key={c.interno}>
                          <td data-etiqueta="Encabezado">{c.visible}</td>
                          <td data-etiqueta="Interno"><code>{c.interno}</code></td>
                          <td data-etiqueta="Tipo">{c.tipo}</td>
                          <td data-etiqueta="Indexada">{c.indexada ? 'Sí' : ''}</td>
                          <td><IonButton size="small" fill="clear" onClick={() => navigator.clipboard.writeText(c.interno).then(() => aviso('Copiado.'))}><IonIcon icon={copyOutline} /></IonButton></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </IonAccordion>
            </IonAccordionGroup>
          </IonCardContent>
        </IonCard>
      ))}
    </Pagina>
  )
}
