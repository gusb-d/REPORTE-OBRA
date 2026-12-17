// "Tiempo real": revisa cada N segundos el estatus de los reportes de la semana
// de los proyectos del gerente (o del responsable) y avisa cuando algo cambia.
import { useSyncExternalStore } from 'react'
import config from '../config.js'
import { sesionActual } from './sesion'
import { aviso } from './ui'
import { log } from './log'
import { listarProyectos } from '../repos/proyectosRepo'
import { listarSemana } from '../repos/reportesRepo'
import { semanaISO } from '../utils/fechas'
import type { Proyecto, Reporte } from '../repos/modelos'

export interface EstadoVigilancia {
  proyectos: Proyecto[] // proyectos que vigila el usuario
  reportes: Record<string, Reporte> // por segmento, semana actual
  actualizado: string | null
  semana: string
}

let estado: EstadoVigilancia = { proyectos: [], reportes: {}, actualizado: null, semana: semanaISO() }
const oyentes = new Set<() => void>()
let temporizador: ReturnType<typeof setInterval> | null = null
let primeraVez = true

export const useVigilancia = () =>
  useSyncExternalStore((fn) => { oyentes.add(fn); return () => { oyentes.delete(fn) } }, () => estado)

function misProyectos(todos: Proyecto[]) {
  const s = sesionActual()
  const id = s.usuario?.id
  return todos.filter((p) => (s.roles.gerente && p.gerenteId === id) || (s.roles.usuario && p.residenteId === id && p.visible && p.enEjecucion))
}

export async function notificar(titulo: string, cuerpo: string) {
  aviso(`${titulo}: ${cuerpo}`, 'info')
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(titulo, { body: cuerpo, icon: '/icono-192.png', tag: titulo + cuerpo })
    else new Notification(titulo, { body: cuerpo, icon: '/icono-192.png' })
  } catch { /* el navegador no permite notificaciones */ }
}

export async function pedirPermisoNotificaciones() {
  if (!('Notification' in window)) throw new Error('Este navegador no soporta notificaciones.')
  return Notification.requestPermission()
}

export async function revisar(forzar = false) {
  try {
    const semana = semanaISO()
    const proyectos = misProyectos(await listarProyectos(forzar))
    const segmentos = new Set(proyectos.map((p) => p.segmento))
    const reportes = Object.fromEntries((await listarSemana(semana)).filter((r) => segmentos.has(r.segmento)).map((r) => [r.segmento, r]))

    if (!primeraVez && semana === estado.semana) {
      for (const p of proyectos) {
        const antes = estado.reportes[p.segmento]
        const ahora = reportes[p.segmento]
        if (ahora && (!antes || antes.estatus !== ahora.estatus || antes.modificado !== ahora.modificado)) {
          const que = !antes ? 'envió su reporte' : antes.estatus !== ahora.estatus ? `cambió a ${ahora.estatus}` : 'se actualizó'
          notificar(`Segmento ${p.segmento}`, `${ahora.responsable || p.residente}: ${que} (${ahora.avance}%)`)
        }
      }
    }
    primeraVez = false
    estado = { proyectos, reportes, actualizado: new Date().toISOString(), semana }
    oyentes.forEach((fn) => fn())
  } catch (e) {
    log.aviso('vigilancia.error', e)
  }
}

export function iniciarVigilancia() {
  if (temporizador) return
  const s = sesionActual()
  if (!s.roles.gerente && !s.roles.usuario) return
  revisar()
  const seg = Number((config as unknown as { actualizacionSegundos?: number }).actualizacionSegundos) || 60
  temporizador = setInterval(() => revisar(true), Math.max(30, seg) * 1000)
}

export function detenerVigilancia() {
  if (temporizador) clearInterval(temporizador)
  temporizador = null
  primeraVez = true
}
