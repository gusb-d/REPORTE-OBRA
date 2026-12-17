// Reglas de negocio de los reportes. En el ERP esta lógica pasa al backend en C#.
// Relación: REPORTE_SEMANAL.SEGMENTO = PROYECTOS.SEGMENTO (llave única).
// El responsable de obra SIEMPRE es el usuario asignado en PROYECTOS.
import config from '../config.js'
import { sesionActual, permisos } from './sesion'
import { enviarCorreo, escapar, correosAprobadores } from './correo'
import { log } from './log'
import { aviso } from './ui'
import { guardarAlAprobar, almacenarReporte } from './almacenamiento'
import { agregarAdjunto } from '../repos/adjuntosRepo'
import { crearReporte, actualizarReporte, listarPorSegmento, obtenerReporte, deshacerCreacion, tocarReporte } from '../repos/reportesRepo'
import { registrarHistorial } from '../repos/historialRepo'
import { obtenerPorSegmento } from '../repos/proyectosRepo'
import { usuarioPorId, correoUsuario } from '../repos/usuariosRepo'
import { esDiaDeEnvio, semanaISO, textoDiasEnvio, fmtFecha, sello } from '../utils/fechas'
import type { Proyecto, Reporte } from '../repos/modelos'
import { GUARDAR, es, bloqueado } from '../utils/estatus'

// Texto de estatus para GUARDAR (config.js) y helpers para COMPARAR (utils/estatus)
const E = GUARDAR

function exigir(condicion: boolean, mensaje = 'No tienes permiso para esta acción.') {
  if (!condicion) throw new Error(mensaje)
}

export async function reporteDeLaSemana(segmento: string, semana = semanaISO()) {
  return (await listarPorSegmento(segmento)).find((r) => r.semana === semana) || null
}

/** Avance del reporte anterior a esa semana (para avisar si retrocede). */
export async function avanceAnterior(segmento: string, semana: string): Promise<number | null> {
  const previos = (await listarPorSegmento(segmento)).filter((r) => r.semana && r.semana < semana).sort((a, b) => b.semana.localeCompare(a.semana))
  return previos.length ? previos[0].avance : null
}

export function puedeEnviarProyecto(p: Proyecto) {
  const s = sesionActual()
  return permisos(s).enviarReportes && (s.roles.administrador || (!!s.usuario && s.usuario.id === p.residenteId))
}

const errorDia = () => new Error(`Según la hora del servidor hoy no es ${textoDiasEnvio()}. Envío cancelado.`)

export interface DatosEnvio { proyecto: Proyecto; avance: number; fechaInicio: string | null; fechaFinal: string | null; archivo: File }

/** Enviar o reenviar el reporte de la semana con su .pptx como "Dato adjunto". */
export async function enviarReporte({ proyecto, avance, fechaInicio, fechaFinal, archivo }: DatosEnvio) {
  exigir(puedeEnviarProyecto(proyecto), 'Solo el responsable de obra asignado en el proyecto puede enviar el reporte.')
  if (!esDiaDeEnvio()) throw new Error(`Los reportes solo se pueden enviar ${textoDiasEnvio()}.`)
  if (!archivo) throw new Error('Adjunta el archivo .pptx del reporte.')
  if (!/\.pptx$/i.test(archivo.name)) throw new Error('El archivo debe ser PowerPoint (.pptx).')
  const av = Number(avance)
  if (Number.isNaN(av) || av < 0 || av > 100) throw new Error('El avance debe estar entre 0 y 100.')

  const residente = usuarioPorId(proyecto.residenteId)
  const gerente = usuarioPorId(proyecto.gerenteId)
  const semana = semanaISO()
  const prefijo = `${semana}_${sello()}`
  const existente = await reporteDeLaSemana(proyecto.segmento, semana)
  if (existente && bloqueado(existente.estatus)) throw new Error(`El reporte de la semana ${semana} ya fue ${existente.estatus.toLowerCase()}.`)

  const datos = { segmento: proyecto.segmento, avance: av, estatus: E.pendiente, fechaInicio, fechaFinal, semana, comentarios: '', eliminado: false, responsable: residente, gerente }
  let reporteId: number
  let adjunto: string

  if (!existente) {
    // 1) crear  2) validar día con hora del servidor  3) adjuntar (si falla, se deshace)
    const nuevo = await crearReporte(datos)
    if (!esDiaDeEnvio(nuevo.creado)) {
      await deshacerCreacion(nuevo.id).catch(() => {})
      log.aviso('reporte.fuera_de_dia', { segmento: proyecto.segmento, servidor: nuevo.creado })
      throw errorDia()
    }
    try {
      adjunto = await agregarAdjunto(nuevo.id, archivo, prefijo)
    } catch (e) {
      await deshacerCreacion(nuevo.id).catch(() => {})
      throw new Error(`No se pudo adjuntar el archivo, el envío se canceló: ${(e as Error).message}`)
    }
    reporteId = nuevo.id
  } else {
    // Reenvío: 1) hora y estatus del servidor  2) adjuntar  3) actualizar campos
    const servidor = await tocarReporte(existente.id, existente.semana)
    if (!esDiaDeEnvio(servidor.modificado)) throw errorDia()
    if (bloqueado(servidor.estatus)) throw new Error(`El reporte ya fue ${servidor.estatus.toLowerCase()} mientras lo enviabas.`)
    adjunto = await agregarAdjunto(existente.id, archivo, prefijo)
    await actualizarReporte(existente.id, datos)
    reporteId = existente.id
  }

  const anterior = await avanceAnterior(proyecto.segmento, semana).catch(() => null)
  const retroceso = anterior !== null && av < anterior ? ` | Avance menor que la semana anterior (${anterior}% -> ${av}%)` : ''

  await registrarHistorial({
    accion: existente ? 'REENVIADO' : 'ENVIADO', reporteId, segmento: proyecto.segmento, proyecto: proyecto.proyecto,
    avance: av, estatus: E.pendiente, responsable: residente, gerente, comentarios: `Archivo: ${adjunto}${retroceso}`
  })

  const para = [
    ...(config.notificarAprobadorAlEnviar ? correosAprobadores() : []),
    ...(config.notificarGerenteAlEnviar ? [correoUsuario(proyecto.gerenteId)] : [])
  ]
  await enviarCorreo({
    para,
    asunto: `Reporte ${existente ? 'reenviado' : 'nuevo'}: segmento ${proyecto.segmento}`,
    html: `<p><b>${escapar(sesionActual().nombre)}</b> envio el reporte de la semana <b>${semana}</b>.</p>
      <p>Proyecto: ${escapar(proyecto.proyecto)}<br>Segmento: ${escapar(proyecto.segmento)}<br>Avance: ${av}%</p>
      ${retroceso ? `<p style="color:#b26a00"><b>Atencion:</b> el avance es menor que la semana anterior (${anterior}%).</p>` : ''}`
  }).catch((e) => log.aviso('correo.envio_fallo', e))

  log.info(existente ? 'reporte.reenviado' : 'reporte.enviado', { reporteId, segmento: proyecto.segmento, semana, avance: av, archivo: adjunto })
  return reporteId
}

const involucrados = (r: Reporte, p: Proyecto | null) => [correoUsuario(p?.residenteId), correoUsuario(p?.gerenteId), correoUsuario(r.responsableId), correoUsuario(r.gerenteId)]

/** Antes de cambiar el estatus se relee el reporte: debe seguir PENDIENTE y sin cambios. */
async function verificarPendiente(r: Reporte) {
  const actual = await obtenerReporte(r.id)
  if (actual.eliminado) throw new Error('El reporte fue eliminado. Actualiza la bandeja.')
  if (!es(actual.estatus, 'pendiente')) throw new Error(`El reporte ya está ${actual.estatus}. Actualiza la bandeja.`)
  if (actual.modificado !== r.modificado || actual.avance !== r.avance) throw new Error('El responsable reenvió el reporte mientras lo revisabas. Actualiza la bandeja.')
  return actual
}

/** 100% -> FINALIZADO; si no, APROBADO. FINALIZADO solo lo asigna el aprobador. */
export const estatusAlAprobar = (r: Reporte) => (r.avance >= 100 ? E.finalizado : E.aprobado)

export async function aprobarReporte(reporte: Reporte, comentario = '') {
  exigir(permisos().aprobar)
  const r = await verificarPendiente(reporte)
  const nuevo = estatusAlAprobar(r)
  await actualizarReporte(r.id, { estatus: nuevo, comentarios: comentario })
  const p = await obtenerPorSegmento(r.segmento)
  await registrarHistorial({ accion: nuevo, reporteId: r.id, segmento: r.segmento, proyecto: p?.proyecto, avance: r.avance, estatus: nuevo, responsable: usuarioPorId(p?.residenteId), gerente: usuarioPorId(p?.gerenteId), comentarios: comentario })
  await enviarCorreo({
    para: involucrados(r, p),
    asunto: `Reporte ${nuevo}: segmento ${r.segmento}`,
    html: `<p>El reporte de la semana <b>${escapar(r.semana || fmtFecha(r.creado))}</b> fue <b style="color:#2e7d32">${nuevo}</b>.</p>
      <p>Proyecto: ${escapar(p?.proyecto || '')}<br>Segmento: ${escapar(r.segmento)}<br>Avance: ${r.avance}%</p>
      ${comentario ? `<p><b>Comentarios:</b><br>${escapar(comentario)}</p>` : ''}`
  }).catch((e) => log.aviso('correo.aprobacion_fallo', e))
  log.info('reporte.' + nuevo.toLowerCase(), { reporteId: r.id, segmento: r.segmento, avance: r.avance })
  // Copia automática al almacenamiento ordenado (no detiene la aprobación si falla)
  if (guardarAlAprobar()) {
    await almacenarReporte({ ...r, estatus: nuevo }).catch((e) => {
      log.aviso('almacenamiento.fallo', { reporteId: r.id, mensaje: (e as Error).message })
      aviso(`Aprobado, pero no se pudo guardar en el almacenamiento: ${(e as Error).message}`, 'info')
    })
  }
  return nuevo
}

export async function rechazarReporte(reporte: Reporte, comentario: string) {
  exigir(permisos().aprobar)
  if (!comentario?.trim()) throw new Error('Escribe el motivo de la devolución.')
  const r = await verificarPendiente(reporte)
  await actualizarReporte(r.id, { estatus: E.rechazado, comentarios: comentario })
  const p = await obtenerPorSegmento(r.segmento)
  await registrarHistorial({ accion: E.rechazado, reporteId: r.id, segmento: r.segmento, proyecto: p?.proyecto, avance: r.avance, estatus: E.rechazado, responsable: usuarioPorId(p?.residenteId), gerente: usuarioPorId(p?.gerenteId), comentarios: comentario })
  await enviarCorreo({
    para: involucrados(r, p),
    asunto: `Reporte RECHAZADO: segmento ${r.segmento}`,
    html: `<p>El reporte de la semana <b>${escapar(r.semana || fmtFecha(r.creado))}</b> fue <b style="color:#c62828">RECHAZADO</b>.</p>
      <p>Proyecto: ${escapar(p?.proyecto || '')}<br>Segmento: ${escapar(r.segmento)}<br>Avance: ${r.avance}%</p>
      <p><b>Motivo de la devolucion:</b><br>${escapar(comentario)}</p><p>Corrige y reenvia el reporte (${textoDiasEnvio()}).</p>`
  }).catch((e) => log.aviso('correo.rechazo_fallo', e))
  log.info('reporte.rechazado', { reporteId: r.id, segmento: r.segmento })
}

/** Aprobador/Administrador: sube una versión corregida del .pptx (no cambia el estatus). */
export async function reemplazarArchivo(reporte: Reporte, archivo: File, nota = '') {
  exigir(permisos().editarArchivos)
  if (!/\.pptx$/i.test(archivo.name)) throw new Error('El archivo debe ser PowerPoint (.pptx).')
  const nombre = await agregarAdjunto(reporte.id, archivo, `${reporte.semana || semanaISO()}_${sello()}_EDITADO`)
  const p = await obtenerPorSegmento(reporte.segmento)
  await registrarHistorial({ accion: 'ARCHIVO_EDITADO', reporteId: reporte.id, segmento: reporte.segmento, proyecto: p?.proyecto, avance: reporte.avance, estatus: reporte.estatus, responsable: usuarioPorId(p?.residenteId), gerente: usuarioPorId(p?.gerenteId), comentarios: `Archivo: ${nombre}${nota ? ' | ' + nota : ''}` })
  log.info('reporte.archivo_editado', { reporteId: reporte.id, segmento: reporte.segmento, archivo: nombre })
  return nombre
}

/** Borrado lógico (solo Administrador): ELIMINADO = SI; registro y adjuntos se conservan. */
export async function eliminarReporte(reporte: Reporte, motivo = '') {
  exigir(permisos().eliminar, 'Solo un administrador puede eliminar reportes.')
  await actualizarReporte(reporte.id, { eliminado: true })
  const p = await obtenerPorSegmento(reporte.segmento)
  await registrarHistorial({ accion: 'ELIMINADO', reporteId: reporte.id, segmento: reporte.segmento, proyecto: p?.proyecto, avance: reporte.avance, estatus: reporte.estatus, responsable: usuarioPorId(p?.residenteId), gerente: usuarioPorId(p?.gerenteId), comentarios: motivo })
  log.info('reporte.eliminado', { reporteId: reporte.id, segmento: reporte.segmento, motivo })
}
