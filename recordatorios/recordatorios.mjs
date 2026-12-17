// =====================================================================
//  Recordatorios a residentes de obra (2 veces al día, lunes a viernes)
//  Uso:
//     node --env-file=.env recordatorios.mjs            -> envía
//     node --env-file=.env recordatorios.mjs --prueba   -> solo muestra
//     node --env-file=.env recordatorios.mjs --forzar   -> ignora el día
//  Requiere Node 20.6 o superior. Sin dependencias.
//  Lee las listas y columnas de ../src/config.js (el mismo de la app).
// =====================================================================
//  Logs: logs/recordatorios-AAAA-MM-DD.log (carpeta en LOG_DIR)
import { pathToFileURL } from 'node:url'
import config from '../src/config.js'
import { crearLog } from '../server/logArchivo.mjs'

const log = crearLog('recordatorios')
const { TENANT_ID, CLIENT_ID, CLIENT_SECRET } = process.env
// El remitente se decide en cada ejecución: BUZON_REMITENTE (.env) > panel de configuración > config.js
const remitente = () => process.env.BUZON_REMITENTE || config.buzonSistemas

// ---------------- Fechas (zona horaria de config) ----------------
const TZ = config.zonaHoraria
const DIAS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
const NOMBRES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
function partes(fecha = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
    .formatToParts(fecha).map((x) => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, dia: DIAS[p.weekday] }
}
function semanaISO(fecha = new Date()) {
  const { y, m, d } = partes(fecha)
  const t = new Date(Date.UTC(y, m - 1, d))
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7) + 3)
  const anio = t.getUTCFullYear()
  const pj = new Date(Date.UTC(anio, 0, 4))
  pj.setUTCDate(pj.getUTCDate() - ((pj.getUTCDay() + 6) % 7) + 3)
  return `${anio}-W${String(1 + Math.round((t - pj) / 604800000)).padStart(2, '0')}`
}

// Normaliza hostname y sitePath de config.js
function sitio() {
  const hostname = String(config.sharepoint.hostname || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  let sitePath = String(config.sharepoint.sitePath || '').trim().replace(/\/+$/, '')
  if (sitePath && !sitePath.startsWith('/')) sitePath = '/' + sitePath
  return { hostname, sitePath }
}

// SEGMENTO es la llave entre PROYECTOS y REPORTE_SEMANAL (número o texto)
function normSegmento(v) {
  if (v === null || v === undefined) return ''
  const t = String(v).trim()
  const n = t.replace(',', '.')
  return n !== '' && !Number.isNaN(Number(n)) ? String(Number(n)) : t
}

// ---------------- Graph (permisos de aplicación) ----------------
let token = null
async function obtenerToken() {
  const res = await fetch(`https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' })
  })
  const j = await res.json()
  if (!res.ok) throw new Error(`Token: ${j.error_description || j.error}`)
  return j.access_token
}

async function graph(ruta, opciones = {}) {
  token ??= await obtenerToken()
  const url = ruta.startsWith('http') ? ruta : 'https://graph.microsoft.com/v1.0' + ruta
  for (let i = 0; i < 4; i++) {
    const res = await fetch(url, {
      method: opciones.method || 'GET',
      headers: { Authorization: `Bearer ${token}`, Prefer: 'HonorNonIndexedQueriesWarningMayFailRandomly', 'Content-Type': 'application/json' },
      body: opciones.body ? JSON.stringify(opciones.body) : undefined
    })
    if (res.status === 429 || res.status === 503) {
      await new Promise((r) => setTimeout(r, Number(res.headers.get('Retry-After') || 2) * 1000))
      continue
    }
    if (!res.ok) throw new Error(`${res.status} ${url}: ${await res.text()}`)
    return res.status === 202 || res.status === 204 ? null : res.json()
  }
  throw new Error('Graph no respondió')
}

async function todo(ruta) {
  const out = []
  let url = ruta
  while (url) {
    const r = await graph(url)
    out.push(...r.value)
    url = r['@odata.nextLink']
  }
  return out
}

// ---------------- Panel de configuración (lista CONFIG_APP) ----------------
// Aplica sobre config.js los ajustes guardados desde /configuracion. Solo las claves que usa este script.
const CLAVES_PANEL = ['urlApp', 'buzonSistemas', 'listaUsuariosId', 'diasEnvio', 'diasRecordatorio']
async function aplicarPanel(siteId) {
  const nombre = config.configuracion?.lista || 'CONFIG_APP'
  try {
    const items = await todo(`/sites/${siteId}/lists/${encodeURIComponent(nombre)}/items?expand=fields(select=Title,VALOR)&$top=100`)
    const item = items.find((i) => String(i.fields?.Title || '').trim().toLowerCase() === 'ajustes')
    if (!item) return
    const ajustes = JSON.parse(item.fields.VALOR || '{}')
    const aplicadas = CLAVES_PANEL.filter((k) => ajustes[k] !== undefined && ajustes[k] !== '')
    for (const k of aplicadas) config[k] = ajustes[k]
    log('info', 'recordatorios.config_panel', { claves: aplicadas })
  } catch (e) {
    // Sin lista (404) o sin permiso: se usa config.js
    log('info', 'recordatorios.config_archivo', { motivo: String(e.message).slice(0, 120) })
  }
}

// ---------------- Lógica ----------------
export async function ejecutarRecordatorios({ prueba = false, forzar = false } = {}) {
  if (!TENANT_ID || !CLIENT_ID || !CLIENT_SECRET) throw new Error('Faltan TENANT_ID, CLIENT_ID o CLIENT_SECRET')
  token = null // token nuevo en cada ejecución
  const { hostname, sitePath } = sitio()
  const site = await graph(sitePath ? `/sites/${hostname}:${sitePath}` : `/sites/${hostname}`)
  await aplicarPanel(site.id)
  const hoy = partes()
  if (!forzar && !config.diasRecordatorio.includes(hoy.dia)) {
    log('info', 'recordatorios.omitido', { motivo: `Hoy es ${NOMBRES[hoy.dia]}` })
    return { enviados: 0, errores: 0 }
  }
  const semana = semanaISO()
  const esDiaEnvio = config.diasEnvio.includes(hoy.dia)
  const diasEnvio = config.diasEnvio.map((d) => NOMBRES[d]).join(' y ')

  const lista = (n) => `/sites/${site.id}/lists/${encodeURIComponent(n)}`

  // Usuarios del sitio (id -> correo). La lista oculta cambia de nombre según el idioma,
  // por eso se usa su Id (config.listaUsuariosId) o se busca por su URL (_catalogs/users).
  let uilId = config.listaUsuariosId
  if (!uilId) {
    const listas = await todo(`/sites/${site.id}/lists?$select=id,name,displayName,webUrl,system`)
    uilId = listas.find((l) => /\/_catalogs\/users\/?$/i.test(l.webUrl || '') || l.name === 'users')?.id
    if (!uilId) throw new Error('No se encontró la lista de usuarios del sitio. Pon listaUsuariosId en src/config.js (el valor aparece en /diagnostico).')
  }
  const uil = await todo(`/sites/${site.id}/lists/${uilId}/items?expand=fields(select=Title,EMail,UserName)&$top=500`)
  const usuarios = new Map(uil.map((u) => [Number(u.id), { nombre: u.fields.Title, correo: u.fields.EMail || u.fields.UserName }]))

  // Proyectos visibles en ejecución con residente
  const P = config.listas.proyectos.campos
  const V = config.valores
  const proyectos = (await todo(`${lista(config.listas.proyectos.nombre)}/items?expand=fields&$top=500`))
    .map((i) => i.fields)
    .filter((f) => String(f[P.visibles] || '').trim().toUpperCase() === String(V.visibleSi).trim().toUpperCase())
    .filter((f) => String(f[P.estatus] || '').trim().toUpperCase() === String(V.proyectoEnEjecucion).trim().toUpperCase())
    .filter((f) => f[P.residente + 'LookupId'])
    .map((f) => ({ id: Number(f.id), segmento: normSegmento(f[P.segmento]), nombre: f[P.proyecto] || '', residenteId: Number(f[P.residente + 'LookupId']) }))

  // Reportes de esta semana
  const R = config.listas.reportes.campos
  let reportes
  try {
    reportes = await todo(`${lista(config.listas.reportes.nombre)}/items?expand=fields&$top=500&$filter=${encodeURIComponent(`fields/${R.semana} eq '${semana}'`)}`)
  } catch {
    reportes = (await todo(`${lista(config.listas.reportes.nombre)}/items?expand=fields&$top=500`)).filter((i) => i.fields[R.semana] === semana)
  }
  const estadoPorProyecto = new Map()
  for (const r of reportes) {
    const f = r.fields
    if (f[R.eliminado] === true || String(f[R.eliminado] ?? '').trim().toUpperCase() === (V.eliminadoSi || 'SI')) continue
    estadoPorProyecto.set(normSegmento(f[R.segmento]), String(f[R.estatus] || '').trim().toUpperCase())
  }

  // Agrupar pendientes por residente (sin reporte o RECHAZADO)
  const porResidente = new Map()
  for (const p of proyectos) {
    const est = estadoPorProyecto.get(p.segmento)
    if (est && est !== String(V.reporte.rechazado).trim().toUpperCase()) continue
    if (!porResidente.has(p.residenteId)) porResidente.set(p.residenteId, [])
    porResidente.get(p.residenteId).push({ ...p, estado: est || V.sinReporte || 'SIN REPORTE' })
  }

  log('info', 'recordatorios.inicio', { semana, prueba, proyectos: proyectos.length, residentesConPendientes: porResidente.size })
  let enviados = 0
  let errores = 0

  for (const [id, pendientes] of porResidente) {
    const u = usuarios.get(id)
    if (!u?.correo) {
      log('aviso', 'recordatorios.sin_correo', { usuarioSitio: id })
      continue
    }
    const filas = pendientes.map((p) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee"><b>${p.segmento}</b></td><td style="padding:6px 10px;border-bottom:1px solid #eee">${p.nombre}</td><td style="padding:6px 10px;border-bottom:1px solid #eee">${p.estado}</td></tr>`).join('')
    const aviso = esDiaEnvio
      ? `<p style="color:#a8261f"><b>Hoy está habilitado el envío.</b> No lo dejes para el final.</p>`
      : `<p>El envío se habilita <b>${diasEnvio}</b>. Ve preparando tu presentación.</p>`
    const html = `
      <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;border:1px solid #ddd">
        <div style="background:#a8261f;color:#fff;padding:16px 20px;font-size:18px;font-weight:600">Recordatorio: reporte semanal ${semana}</div>
        <div style="padding:20px;font-size:14px;color:#222">
          <p>Hola ${u.nombre}, tienes ${pendientes.length} reporte(s) pendiente(s) esta semana:</p>
          <table style="border-collapse:collapse;width:100%">${filas}</table>
          ${aviso}
          <p style="margin-top:24px"><a href="${config.urlApp}" style="background:#a8261f;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px">Abrir Reportes de Obra</a></p>
        </div>
      </div>`

    if (prueba) {
      log('info', 'recordatorios.prueba', { para: u.correo, segmentos: pendientes.map((p) => p.segmento) })
      continue
    }
    try {
      await graph(`/users/${encodeURIComponent(remitente())}/sendMail`, {
        method: 'POST',
        body: {
          message: { subject: `Recordatorio: reporte semanal ${semana}`, body: { contentType: 'HTML', content: html }, toRecipients: [{ emailAddress: { address: u.correo } }] },
          saveToSentItems: false
        }
      })
      enviados++
      log('info', 'recordatorios.enviado', { para: u.correo, segmentos: pendientes.map((p) => p.segmento) })
    } catch (e) {
      errores++
      log('error', 'recordatorios.error_envio', { para: u.correo, mensaje: e.message })
    }
  }
  log('info', 'recordatorios.fin', { semana, enviados, errores })
  return { enviados, errores }
}

// Ejecución directa desde la línea de comandos
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  ejecutarRecordatorios({ prueba: process.argv.includes('--prueba'), forzar: process.argv.includes('--forzar') })
    .catch((e) => {
      log('error', 'recordatorios.fallo', { mensaje: e.message })
      process.exitCode = 1
    })
}
