// Programador para Docker: se queda corriendo y ejecuta los recordatorios
// a las horas de HORAS_RECORDATORIO (hora de config.zonaHoraria).
// Ejemplo: HORAS_RECORDATORIO=09:00,16:00
import config from '../src/config.js'
import { ejecutarRecordatorios } from './recordatorios.mjs'
import { crearLog, limpiarLogs } from '../server/logArchivo.mjs'

const log = crearLog('recordatorios')
const HORAS = (process.env.HORAS_RECORDATORIO || '09:00,16:00')
  .split(',')
  .map((h) => h.trim().padStart(5, '0'))
  .filter((h) => /^\d{2}:\d{2}$/.test(h))

const ahoraLocal = () => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date()).map((x) => [x.type, x.value])
  )
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` }
}

let ultima = ''
let corriendo = false

async function revisar() {
  const { fecha, hora } = ahoraLocal()
  const clave = `${fecha} ${hora}`
  if (corriendo || !HORAS.includes(hora) || clave === ultima) return
  ultima = clave
  corriendo = true
  try {
    await ejecutarRecordatorios()
  } catch (e) {
    log('error', 'recordatorios.fallo', { mensaje: e.message })
  } finally {
    corriendo = false
  }
}

log('info', 'programador.iniciado', { horas: HORAS, zona: config.zonaHoraria, dias: config.diasRecordatorio })
limpiarLogs()
setInterval(revisar, 20000)
setInterval(limpiarLogs, 24 * 3600000)
revisar()

process.on('SIGTERM', () => {
  log('info', 'programador.detenido')
  process.exit(0)
})
