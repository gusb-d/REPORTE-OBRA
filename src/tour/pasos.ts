// Pasos del recorrido interactivo. Cada paso señala un componente real de la app
// (marcado en el código con data-tour="...") y, según el modo, pide al usuario que le haga clic.
//
//  modo 'clic'     → el clic llega al componente real (navega, abre). Ideal para el menú.
//  modo 'simular'  → el clic se detiene en el recorrido: no ejecuta nada (aprobar, enviar, exportar…)
//  modo 'ver'      → solo se ilumina; el usuario presiona "Entendido".
import type { Permisos } from '../services/sesion'

export type ModoPaso = 'clic' | 'simular' | 'ver'

export interface PasoTour {
  id: string
  titulo: string
  texto: string
  modo: ModoPaso
  ancla?: string // valor de data-tour; sin ancla = tarjeta centrada
  ruta?: string // pantalla donde está el componente (se navega sola si hace falta)
  menu?: boolean // el componente está en el menú lateral (en celular se abre el menú)
  siNoExiste?: string // texto si el componente no está en pantalla (p. ej. sin datos)
}

const menu = (ruta: string, nombre: string, para: string): PasoTour => ({
  id: `menu${ruta}`, ancla: `menu-${ruta}`, menu: true, modo: 'clic',
  titulo: nombre, texto: `${para} Haz clic en "${nombre}".`
})

export function armarRecorrido(p: Permisos, nombre: string, dias: string): PasoTour[] {
  const pila = nombre ? nombre.split(' ')[0].charAt(0).toUpperCase() + nombre.split(' ')[0].slice(1).toLowerCase() : ''
  const pasos: PasoTour[] = [
    {
      id: 'bienvenida', modo: 'ver', titulo: `¡Hola${pila ? ', ' + pila : ''}!`,
      texto: 'Te mostraremos dónde está cada cosa. Cuando algo se ilumine, haz clic en él para continuar.'
    },
    {
      id: 'menu', ancla: 'menu-lista', menu: true, modo: 'ver', titulo: 'Tu menú',
      texto: 'Aquí están tus secciones. Solo aparecen las que corresponden a tu perfil.'
    }
  ]

  if (p.verMisProyectos) {
    pasos.push(
      menu('/mis-proyectos', 'Mis proyectos', 'Aquí están los proyectos donde eres responsable de obra.'),
      {
        id: 'tarjeta', ancla: 'tarjeta-proyecto', ruta: '/mis-proyectos', modo: 'clic', titulo: 'Abre un proyecto',
        texto: 'Cada tarjeta es un proyecto y muestra el estatus del reporte de esta semana. Haz clic en uno para abrirlo.',
        siNoExiste: 'Todavía no tienes proyectos asignados. Cuando te asignen uno, aparecerá aquí como tarjeta.'
      },
      {
        id: 'enviar', ancla: 'btn-enviar', ruta: '/proyecto', modo: 'simular', titulo: 'Enviar el reporte',
        texto: `Con este botón envías tu reporte semanal. Se habilita ${dias}. Adjunta el PowerPoint (.pptx). Haz clic para probar (no se envía nada).`,
        siNoExiste: `Dentro de cada proyecto está el botón "Enviar reporte". Se habilita ${dias}.`
      },
      {
        id: 'tabla', ancla: 'tabla-reportes', ruta: '/proyecto', modo: 'ver', titulo: 'Tus reportes',
        texto: 'Aquí ves tus reportes y su estatus. Si alguno dice RECHAZADO, arriba verás el motivo: corrígelo y usa "Corregir y reenviar".',
        siNoExiste: 'Cuando envíes reportes, aquí verás cada uno con su estatus. Si te lo rechazan, verás el motivo.'
      }
    )
  }

  if (p.verPanelGerente) {
    pasos.push(
      menu('/panel-gerente', 'Mis proyectos (gerente)', 'Aquí das seguimiento a tus proyectos.'),
      {
        id: 'resumen', ancla: 'resumen-estatus', ruta: '/panel-gerente', modo: 'ver', titulo: 'Resumen de la semana',
        texto: 'Cuántos reportes hay en cada estatus esta semana. Se actualiza solo cada minuto.'
      },
      {
        id: 'notificaciones', ancla: 'btn-notificaciones', ruta: '/panel-gerente', modo: 'clic', titulo: 'Activa las notificaciones',
        texto: 'Haz clic para recibir un aviso en cuanto un responsable envíe o cambie un reporte. Acepta el permiso del navegador.',
        siNoExiste: 'Ya tienes las notificaciones activas.'
      }
    )
  }

  if (p.aprobar) {
    pasos.push(
      menu('/aprobaciones', 'Aprobaciones', 'Aquí revisas los reportes que envían los responsables.'),
      {
        id: 'pendientes', ancla: 'lista-pendientes', ruta: '/aprobaciones', modo: 'ver', titulo: 'Reportes pendientes',
        texto: 'Esta es la lista de reportes por revisar. Toca uno para ver su detalle y su PowerPoint.'
      },
      {
        id: 'aprobar', ancla: 'btn-aprobar', ruta: '/aprobaciones', modo: 'simular', titulo: 'Aprobar',
        texto: 'Aprueba el reporte. Si el avance es 100% quedará FINALIZADO y se pedirá confirmación. Haz clic para probar (no se aprueba nada).',
        siNoExiste: 'Cuando haya reportes pendientes, aquí aparecerán los botones Aprobar y Rechazar.'
      },
      {
        id: 'rechazar', ancla: 'btn-rechazar', ruta: '/aprobaciones', modo: 'simular', titulo: 'Rechazar',
        texto: 'Rechaza el reporte. Siempre escribe el motivo: le llega por correo al responsable. Haz clic para probar.',
        siNoExiste: 'Al rechazar siempre se pide el motivo, y le llega por correo al responsable.'
      },
      {
        id: 'visor', ancla: 'visor', ruta: '/aprobaciones', modo: 'ver', titulo: 'Vista previa',
        texto: 'Aquí ves el PowerPoint. Puedes abrirlo, descargarlo o subir una versión corregida.',
        siNoExiste: 'Al elegir un reporte pendiente verás aquí su PowerPoint.'
      }
    )
  }

  if (p.exportar) {
    pasos.push(
      menu('/exportar', 'Exportar PDF', 'Aquí conviertes a PDF los reportes aprobados.'),
      {
        id: 'pdf', ancla: 'btn-exportar-pdf', ruta: '/exportar', modo: 'simular', titulo: 'Exportar a PDF',
        texto: 'Convierte el reporte a PDF y lo guarda en SharePoint, en su carpeta. Haz clic para probar.',
        siNoExiste: 'Aquí aparecerán los reportes aprobados con su botón "Exportar PDF".'
      }
    )
  }

  if (p.verTodosLosReportes || p.verPanelGerente) {
    pasos.push(
      menu('/reportes', 'Reportes', 'Aquí consultas los reportes.'),
      {
        id: 'filtros', ancla: 'filtros-reportes', ruta: '/reportes', modo: 'ver', titulo: 'Buscar y filtrar',
        texto: 'Busca por nombre o segmento, filtra por estatus y elige el periodo.'
      }
    )
  }

  if (p.asignar) {
    pasos.push(
      menu('/asignacion', 'Asignación', 'Aquí defines quién es responsable y gerente de cada proyecto.'),
      {
        id: 'asignar', ancla: 'btn-asignar', ruta: '/asignacion', modo: 'simular', titulo: 'Asignar',
        texto: 'Marca uno o varios proyectos y usa este botón. Se avisa por correo al nuevo responsable, al anterior y al gerente.'
      }
    )
  }

  if (p.configurar) {
    pasos.push(
      menu('/configuracion', 'Configuración', 'Aquí cambias buzón, aprobadores, perfiles, días y carpetas sin tocar el código.'),
      {
        id: 'config-pestanas', ancla: 'config-pestanas', ruta: '/configuracion', modo: 'ver', titulo: 'Secciones',
        texto: 'Cada pestaña agrupa ajustes. En Perfiles das o quitas perfiles (incluido Administrador) y en Seguridad proteges la lista para que solo los administradores la editen.'
      }
    )
  }

  if (p.verAnalisis) {
    pasos.push(
      menu('/analisis', 'Análisis financiero', 'Aquí consultas todos los reportes semanales.'),
      {
        id: 'semana', ancla: 'sel-semana', ruta: '/analisis', modo: 'simular', titulo: 'Elige la semana',
        texto: 'Escoge una semana o "Lista completa". También puedes filtrar por estatus o buscar.'
      },
      {
        id: 'excel', ancla: 'btn-excel', ruta: '/analisis', modo: 'simular', titulo: 'Exportar a Excel',
        texto: 'Descarga lo que ves en pantalla en Excel, con los colores de la app y una hoja de resumen. El botón CSV está a un lado.'
      },
      {
        id: 'descargar', ancla: 'btn-descargar', ruta: '/analisis', modo: 'simular', titulo: 'Descargar el PowerPoint',
        texto: 'Descarga el PowerPoint de cada reporte (solo lectura).',
        siNoExiste: 'Cada reporte con archivo tiene un ícono para descargar su PowerPoint.'
      }
    )
  }

  if (p.verHistorial) {
    pasos.push(
      menu('/historial', 'Historial', 'Aquí queda registrado todo lo que pasa con los reportes.'),
      {
        id: 'historial', ancla: 'filtros-historial', ruta: '/historial', modo: 'ver', titulo: 'Historial',
        texto: 'Cada envío, aprobación, devolución y asignación queda aquí. Nadie puede editarlo.'
      }
    )
  }

  pasos.push(
    {
      id: 'tema', ancla: 'selector-tema', menu: true, modo: 'ver', titulo: 'Modo claro u oscuro',
      texto: 'Elige cómo ver la app: claro, oscuro o como tu dispositivo.'
    },
    {
      id: 'repetir', ancla: 'btn-ver-tutorial', menu: true, modo: 'ver', titulo: '¡Listo!',
      texto: 'Si tienes dudas, repite este recorrido aquí en "Ver tutorial" antes de levantar un reporte de falla.'
    }
  )
  return pasos
}
