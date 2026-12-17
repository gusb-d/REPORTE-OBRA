import { actualizarAsignacion } from '../repos/proyectosRepo'
import { registrarHistorial } from '../repos/historialRepo'
import { usuarioPorId } from '../repos/usuariosRepo'
import { enviarCorreo, escapar } from './correo'
import { permisos } from './sesion'
import { log } from './log'
import type { Proyecto, Usuario } from '../repos/modelos'

const correoDe = (u: Usuario | null) => (u ? u.email || u.upn : '')
const listaHtml = (ps: Proyecto[]) => `<ul>${ps.map((p) => `<li><b>${escapar(p.segmento)}</b> - ${escapar(p.proyecto)}</li>`).join('')}</ul>`

/** Asigna residente y/o gerente (solo Administrador). Avisa al nuevo y al anterior. */
export async function asignarProyectos(proyectos: Proyecto[], { residenteId, gerenteId }: { residenteId?: number; gerenteId?: number }) {
  if (!permisos().asignar) throw new Error('Solo un administrador puede asignar proyectos.')
  const errores: string[] = []
  const ganados: Proyecto[] = []
  const perdidos = new Map<number, Proyecto[]>()
  const ganadosGerente: Proyecto[] = []

  for (const p of proyectos) {
    try {
      await actualizarAsignacion(p.id, { residenteId, gerenteId })
      const cambios: string[] = []
      if (residenteId && residenteId !== p.residenteId) {
        cambios.push(`Residente: ${p.residente || '-'} -> ${usuarioPorId(residenteId)?.nombre}`)
        ganados.push(p)
        if (p.residenteId) perdidos.set(p.residenteId, [...(perdidos.get(p.residenteId) || []), p])
      }
      if (gerenteId && gerenteId !== p.gerenteId) {
        cambios.push(`Gerente: ${p.gerente || '-'} -> ${usuarioPorId(gerenteId)?.nombre}`)
        ganadosGerente.push(p)
      }
      if (cambios.length) {
        await registrarHistorial({ accion: 'ASIGNACION', segmento: p.segmento, proyecto: p.proyecto, responsable: usuarioPorId(residenteId || p.residenteId), gerente: usuarioPorId(gerenteId || p.gerenteId), comentarios: cambios.join(' | ') })
        log.info('proyecto.asignado', { segmento: p.segmento, cambios })
      }
    } catch (e) {
      errores.push(`${p.segmento}: ${(e as Error).message}`)
      log.error('proyecto.asignacion_fallo', { segmento: p.segmento, mensaje: (e as Error).message })
    }
  }

  const nuevo = usuarioPorId(residenteId)
  if (nuevo && ganados.length) {
    await enviarCorreo({ para: [correoDe(nuevo)], asunto: 'Se te asignaron proyectos', html: `<p>Hola ${escapar(nuevo.nombre)}, ahora eres <b>responsable de obra</b> de:</p>${listaHtml(ganados)}<p>Te corresponde enviar su reporte semanal.</p>` })
      .catch((e) => log.aviso('correo.asignacion_fallo', e))
  }
  for (const [id, deja] of perdidos) {
    const anterior = usuarioPorId(id)
    if (!anterior) continue
    await enviarCorreo({ para: [correoDe(anterior)], asunto: 'Cambio de responsable en tus proyectos', html: `<p>Hola ${escapar(anterior.nombre)}, ya <b>no eres responsable de obra</b> de:</p>${listaHtml(deja)}<p>Nuevo responsable: <b>${escapar(nuevo?.nombre || '')}</b>.</p>` })
      .catch((e) => log.aviso('correo.asignacion_fallo', e))
  }
  const ger = usuarioPorId(gerenteId)
  if (ger && ganadosGerente.length) {
    await enviarCorreo({ para: [correoDe(ger)], asunto: 'Proyectos asignados como gerente', html: `<p>Hola ${escapar(ger.nombre)}, ahora eres <b>gerente</b> de:</p>${listaHtml(ganadosGerente)}` })
      .catch((e) => log.aviso('correo.asignacion_fallo', e))
  }
  return errores
}
