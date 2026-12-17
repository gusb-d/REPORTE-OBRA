// Escritura de logs en archivos de texto (una línea JSON por evento),
// un archivo por día: logs/<prefijo>-AAAA-MM-DD.log
// Variables: LOG_DIR (carpeta), LOG_RETENCION_DIAS (default 90), LOG_ZONA (default America/Mexico_City)
import fs from 'node:fs'
import path from 'node:path'

const DIR = path.resolve(process.env.LOG_DIR || 'logs')
const RETENCION = Number(process.env.LOG_RETENCION_DIAS || 90)
const ZONA = process.env.LOG_ZONA || 'America/Mexico_City'

fs.mkdirSync(DIR, { recursive: true })

const fechaLocal = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

export function crearLog(prefijo) {
  return function log(nivel, evento, datos = {}) {
    const linea = JSON.stringify({ ts: new Date().toISOString(), nivel, evento, ...datos })
    try {
      fs.appendFileSync(path.join(DIR, `${prefijo}-${fechaLocal()}.log`), linea + '\n')
    } catch (e) {
      console.error('No se pudo escribir el log:', e.message)
    }
    ;(nivel === 'error' ? console.error : console.log)(linea)
  }
}

/** Borra archivos .log más viejos que LOG_RETENCION_DIAS. */
export function limpiarLogs() {
  const limite = Date.now() - RETENCION * 86400000
  for (const f of fs.readdirSync(DIR)) {
    if (!f.endsWith('.log')) continue
    const ruta = path.join(DIR, f)
    try {
      if (fs.statSync(ruta).mtimeMs < limite) fs.unlinkSync(ruta)
    } catch { /* ignorar */ }
  }
}
