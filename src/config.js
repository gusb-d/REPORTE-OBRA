// =====================================================================
//  CONFIGURACIÓN — ESTE ES EL ÚNICO ARCHIVO QUE HAY QUE EDITAR
// =====================================================================
//  * Los nombres de columnas son los NOMBRES INTERNOS de SharePoint,
//    no el encabezado que ves en la lista. Se consultan en /diagnostico.
//  * La columna que SharePoint creó como "Título" siempre se llama "Title".
//  * Este archivo también lo usa el script de recordatorios (Node),
//    por eso no debe usar "window" ni nada del navegador.
//  * Es JavaScript (no TypeScript) a propósito. Sus tipos están en config.d.ts.
// =====================================================================

export default {
  // ---------------- Registro de la app en Entra ID ----------------
  auth: {
    clientId: 'af194dfc-f561-4f1e-a0a2-c028817e6fc8',
    tenantId: '0b511626-b017-473a-9f57-8a1dbf728514',
    redirectUri: '' // vacío = usa la URL donde corre la app
  },

  // ---------------- Sitio de SharePoint ----------------
  sharepoint: {
    hostname: 'grupomafa.sharepoint.com',
    sitePath: '/sites/Sistemas'
  },

  // URL pública de esta app (se usa en los botones de los correos)
  urlApp: 'https://reportes.grupomafa.com', // <-- CAMBIAR por la URL real cuando la publiquen

  // Id de la lista oculta de usuarios (solo recordatorios). Cópialo de /diagnostico.
  listaUsuariosId: '',

  // ---------------- Perfiles (roles de aplicación en Entra ID) ----------------
  // El "Valor" de cada rol en el registro de la app debe ser exactamente este texto.
  roles: {
    administrador: 'Administrador', // Sistemas: todo
    aprobador: 'Aprobador', // aprueba, rechaza, ve todos los reportes, exporta PDF
    gerente: 'Gerente', // ve sus proyectos y el estatus en tiempo real
    usuario: 'Usuario', // responsable de obra
    analista: 'AnalistaFinanciero' // solo consulta REPORTE SEMANAL, descarga PowerPoint y exporta CSV/Excel
  },

  // ---------------- Personas y avisos ----------------
  // Reciben aviso cuando un responsable envía un reporte (antes: "aprobador")
  correosAprobadores: ['gustavo.munguia@grupomafa.com'],
  buzonSistemas: 'sistemas@grupomafa.com', // remitente de los recordatorios
  notificarAprobadorAlEnviar: true,
  notificarGerenteAlEnviar: true, // el gerente del proyecto también recibe el aviso de envío

  // Cada cuántos segundos se revisan cambios de estatus (panel del gerente y avisos)
  actualizacionSegundos: 60,

  // Manda los logs del navegador al servidor del contenedor (logs/app-*.log).
  // Ponlo en false si publicas en Azure Static Web Apps (no tiene /api/log).
  registroEnServidor: true,

  // ---------------- Exportación a PDF ----------------
  // PDF en: <biblioteca>/<carpeta>/<segmento>/Reporte_<segmento>_<semana>.pdf
  // biblioteca vacía = la biblioteca de documentos principal del sitio. Sin acentos ni espacios en carpeta.
  exportacion: {
    // Tu propio link: pega aquí el link de la carpeta de SharePoint donde quieres los PDF
    // (el de la barra del navegador o el de "Copiar vínculo"). Puede ser de otro sitio.
    // Si lo llenas, se ignoran "biblioteca" y "carpeta" y los PDF quedan en <link>/<segmento>/
    urlCarpeta: '',
    biblioteca: '',
    carpeta: 'Reportes_Clientes',
    estatus: ['aprobado', 'finalizado'], // CLAVES de valores.reporte que se pueden exportar
    perfiles: ['administrador', 'aprobador'] // quién exporta el PDF
  },

  // ---------------- Almacenamiento ordenado de reportes ----------------
  // Guarda cada reporte revisado en:  <raíz>/<AÑO>/<CLIENTE>/<SEGMENTO_PROYECTO>/<RESPONSABLE>/
  //   Reporte_<segmento>_<semana>.pptx  y, al exportar, también el .pdf
  // Nombres de carpeta sin acentos ni caracteres especiales (espacios -> _).
  almacenamiento: {
    activo: true,
    urlRaiz: 'https://grupomafa.sharepoint.com/sites/Sistemas/Documentos%20compartidos/05.APP_STORAGE',
    guardarAlAprobar: true, // copia automática del .pptx al aprobar / finalizar
    pdfEnAlmacen: true, // los PDF exportados se guardan aquí (en lugar de "exportacion")
    perfiles: ['administrador', 'aprobador'] // quién puede guardar manualmente (y necesita permiso de Editar en la carpeta)
  },

  // ---------------- Panel de configuración (/configuracion) ----------------
  // Los ajustes que se cambian desde el panel se guardan en esta lista de SharePoint
  // y MANDAN sobre los valores de este archivo. Si la lista no existe, se usa este archivo.
  // Solo el grupo "grupoAdmins" (y los propietarios del sitio) pueden editar la lista.
  configuracion: {
    lista: 'CONFIG_APP',
    grupoAdmins: 'Admins Reportes Obra'
  },

  // ---------------- Reglas ----------------
  zonaHoraria: 'America/Mexico_City',
  // PRUEBAS: todos los días. Para producción regresa a: diasEnvio: [4, 5]  (jueves y viernes)
  diasEnvio: [0, 1, 2, 3, 4, 5, 6],
  diasRecordatorio: [1, 2, 3, 4, 5], // lunes a viernes

  // ---------------- Valores de catálogo ----------------
  valores: {
    visibleSi: 'SI',
    eliminadoSi: 'SI',
    eliminadoNo: 'NO',
    proyectoEnEjecucion: 'EN EJECUCION',
    estatusProyecto: ['EN EJECUCION', 'STAND BY', 'CERRADO', 'CANCELADO', 'NO CONCRETADO'],
    // CLAVE (no cambiar) : TEXTO en SharePoint (sí se puede cambiar)
    reporte: {
      pendiente: 'PENDIENTE',
      aprobado: 'APROBADO',
      rechazado: 'RECHAZADO',
      finalizado: 'FINALIZADO'
    },
    sinReporte: 'SIN REPORTE'
  },

  // ---------------- Listas y columnas ----------------
  //   clave usada en el código : 'NOMBRE_INTERNO_EN_SHAREPOINT'
  listas: {
    proyectos: {
      nombre: 'PROYECTOS',
      // SEGMENTO es la llave única del proyecto: así se relacionan las 3 listas
      campos: {
        segmento: 'field_0',
        proyecto: 'field_2',
        acronimo: 'Title',
        tipo: 'field_5',
        calle: 'CALLE',
        numExterior: 'NUM_EXTERIOR',
        colonia: 'COLONIA',
        estado: 'ESTADO',
        poblacion: 'CIUDAD',
        codigoPostal: 'CODIGO_POSTAL',
        residente: 'RESIDENTEDEOBRA', // tipo Persona
        supervisor: 'SUPERVISORDESEGURIDAD',
        gerente: 'GERENTE', // tipo Persona
        directivo: 'DIRECTIVO',
        estatus: 'ESTATUS',
        idCliente: 'ID_CLIENTE',
        rfcCliente: 'RFCDECLIENTE',
        razonSocial: 'RAZ_x00d3_NSOCIALDELCLIENTE',
        fechaInicio: 'FECHADEINICIODEPROYECTO',
        fechaConclusion: 'FECHADECONCLUSI_x00d3_N',
        empresa: 'EMPRESA',
        visibles: 'VISIBLES',
        tipoContrato: 'TIPO_CONTRATO',
        numContrato: 'NUM_CONTRATO'
      }
    },

    reportes: {
      nombre: 'REPORTE_SEMANAL_OBRA',
      campos: {
        segmento: 'SEGMENTO',
        avance: 'AVANCE',
        estatus: 'ESTATUS',
        fechaInicio: 'FECHA_INICIO',
        fechaFinal: 'FECHA_FINAL',
        responsable: 'RESPONSABLE_OBRA',
        gerente: 'GERENTE',
        semana: 'SEMANA',
        comentarios: 'COMENTARIOS',
        eliminado: 'ELIMINADO'
      },
      // El .pptx va en "Datos adjuntos". Columnas que Diagnóstico puede crear si faltan:
      crear: { semana: 'texto:indice', comentarios: 'notas', eliminado: 'opcionSiNo' }
    },

    historial: {
      nombre: 'HISTORIAL_AVANCE_DE_OBRA',
      campos: {
        segmento: 'Segmento',
        nombreProyecto: 'NOMBRE_PROYECTO',
        avance: 'AVANCE',
        estatus: 'ESTATUS',
        responsable: 'RESPONSABLE_OBRA',
        gerente: 'GERENTE',
        comentarios: 'COMENTARIOS',
        accion: 'ACCION',
        reporteId: 'REPORTE_ID'
      },
      crear: { accion: 'texto', reporteId: 'numero' }
    }
  }
}
