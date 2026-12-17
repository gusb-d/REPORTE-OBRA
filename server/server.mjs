// Servidor mínimo (sin dependencias) para el contenedor:
//  * sirve la app compilada (dist/) con soporte para rutas de Vue
//  * POST /api/log  -> guarda los eventos del navegador en logs/app-AAAA-MM-DD.log
//  * GET  /salud    -> verificación de vida
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { crearLog, limpiarLogs } from './logArchivo.mjs'

const PUERTO = Number(process.env.PORT || 8080)
const DIST = path.resolve(process.env.DIST_DIR || 'dist')
const log = crearLog('app')

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json'
}
const NIVELES = new Set(['info', 'aviso', 'error'])
const MAX_CUERPO = 32 * 1024

// Límite simple por IP para /api/log: 120 eventos por minuto
const cuotas = new Map()
function dentroDeCuota(ip, n) {
  const ahora = Date.now()
  const c = cuotas.get(ip)
  if (!c || ahora - c.inicio > 60000) {
    cuotas.set(ip, { inicio: ahora, n })
    return true
  }
  c.n += n
  return c.n <= 120
}
setInterval(() => cuotas.clear(), 10 * 60000).unref()

const texto = (v, max) => (v === undefined || v === null ? undefined : String(v).slice(0, max))

function recibirLog(req, res, ip) {
  let cuerpo = ''
  let excedido = false
  req.on('data', (chunk) => {
    cuerpo += chunk
    if (cuerpo.length > MAX_CUERPO) {
      excedido = true
      req.destroy()
    }
  })
  req.on('end', () => {
    if (excedido) return
    let entradas
    try {
      entradas = JSON.parse(cuerpo)
    } catch {
      res.writeHead(400).end()
      return
    }
    if (!Array.isArray(entradas)) entradas = [entradas]
    entradas = entradas.slice(0, 20)
    if (!dentroDeCuota(ip, entradas.length)) {
      res.writeHead(429).end()
      return
    }
    for (const e of entradas) {
      const nivel = NIVELES.has(e?.nivel) ? e.nivel : 'info'
      log(nivel, texto(e?.evento, 100) || 'sin_evento', {
        origen: 'web',
        tsCliente: texto(e?.ts, 40),
        usuario: texto(e?.usuario, 200),
        ruta: texto(e?.ruta, 300),
        datos: texto(JSON.stringify(e?.datos ?? null), 4000),
        ip,
        agente: texto(req.headers['user-agent'], 200)
      })
    }
    res.writeHead(204).end()
  })
}

function servirArchivo(res, archivo, cache) {
  const tipo = TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream'
  res.writeHead(200, {
    'Content-Type': tipo,
    'Cache-Control': cache ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  })
  fs.createReadStream(archivo).pipe(res)
}

const servidor = http.createServer((req, res) => {
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress
  let url
  try {
    url = new URL(req.url, 'http://local')
  } catch {
    res.writeHead(400).end()
    return
  }

  if (url.pathname === '/api/log') {
    if (req.method !== 'POST') return res.writeHead(405).end()
    return recibirLog(req, res, ip)
  }
  if (url.pathname === '/salud') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok')
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()

  let ruta
  try {
    const decodificada = decodeURIComponent(url.pathname)
    if (decodificada.includes('\0')) throw new Error('ruta inválida')
    ruta = path.join(DIST, decodificada)
  } catch {
    return res.writeHead(400).end()
  }
  if (ruta !== DIST && !ruta.startsWith(DIST + path.sep)) return res.writeHead(400).end()

  fs.stat(ruta, (err, st) => {
    if (!err && st.isFile()) return servirArchivo(res, ruta, ruta.includes(`${path.sep}assets${path.sep}`))
    if (path.extname(url.pathname)) {
      res.writeHead(404).end()
      return
    }
    servirArchivo(res, path.join(DIST, 'index.html'), false) // rutas de Vue
  })
})

servidor.on('error', (e) => log('error', 'servidor.error', { mensaje: e.message }))
servidor.listen(PUERTO, () => {
  limpiarLogs()
  setInterval(limpiarLogs, 24 * 3600000).unref()
  log('info', 'servidor.iniciado', { puerto: PUERTO, dist: DIST })
})

for (const s of ['SIGTERM', 'SIGINT']) {
  process.on(s, () => {
    log('info', 'servidor.detenido', { senal: s })
    servidor.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000).unref()
  })
}
