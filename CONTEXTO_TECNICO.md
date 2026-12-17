# Contexto técnico: App "Reportes de Obra" (Grupo MAFA)

> Documento de contexto para otros chats de Claude. Describe el stack, la arquitectura, los datos y las reglas
> de negocio de la app temporal de reportes semanales de obra. Versión de la app: **2.0.0** (diciembre 2026).

## 1. Propósito y alcance

- App **temporal** que reemplaza una Power App para el flujo de **reportes semanales de obra**: el responsable
  de obra sube un PowerPoint por proyecto y semana, el aprobador lo aprueba o lo rechaza, el gerente da
  seguimiento y el reporte revisado se exporta a PDF y se envía al cliente.
- **Los datos siguen en listas de SharePoint Online** (sitio `Sistemas`). No hay base de datos propia.
- Convivirá con el **ERP nuevo** (Ionic + PostgreSQL + C#), que es su sucesor. El código está separado en
  capas (`repos/` = acceso a datos) para que solo se reemplace esa capa por llamadas a la API en C#.
- Idioma de la UI, del código, de los nombres de variables y de los comentarios: **español**.

## 2. Stack y versiones

| Capa | Tecnología | Versión |
|---|---|---|
| UI | Ionic Framework (`@ionic/react`, `@ionic/core`) | 9.0.15 |
| Librería | React / React DOM | 19.3.1 |
| Ruteo | `react-router` / `react-router-dom` (Ionic 9 solo soporta **RR6**) + `@ionic/react-router` | 6.30.6 / 9.0.15 |
| Íconos | ionicons | 8.1.1 |
| Lenguaje | TypeScript (`strict`, `allowJs`) | 5.9.3 |
| Build | Vite + `@vitejs/plugin-react` | 8.4.2 / 6.3.1 |
| PWA | `vite-plugin-pwa` (Workbox 7, `registerType: autoUpdate`) | 2.0.0 |
| Nativo (fase 2, no generado aún) | Capacitor core/cli (sin plataformas android/ios) | 8.6.3 |
| Autenticación | `@azure/msal-browser` (redirect flow, caché en localStorage) | 4.30.0 |
| APIs | Microsoft Graph v1.0 + SharePoint REST (`/_api`) | — |
| Servidor | Node 22 (`node:22-alpine`), `http` nativo sin dependencias | 22.x |
| Despliegue | Docker + Docker Compose (multi-stage) | — |

Decisiones de versión:
- **Capacitor 8** y no 9, a petición del equipo (estable y con menos requisitos).
- **MSAL Browser 4** y no 5: la v5 cambia el flujo de redirección (redirect bridge) y la v4 ya funciona en el tenant.
- **React Router 6**, porque Ionic 9 no soporta RR7. Rutas con `<Route path element={...}>` dentro de `IonRouterOutlet`.
- Modo de Ionic forzado a `md` (`setupIonicReact({ mode: 'md' })`).

## 3. Arquitectura

```
Navegador / PWA (React + Ionic)
  ├── MSAL (Entra ID) ──► tokens Graph + SharePoint
  ├── Microsoft Graph ──► listas, biblioteca (PDF), correo, borradores Outlook, conversión a PDF
  ├── SharePoint REST ─► "Datos adjuntos" de elementos de lista y usuarios del sitio
  └── POST /api/log ───► servidor del contenedor (logs en archivos)

Contenedor "web"            : Node sirve dist/ (SPA fallback) + /api/log + /salud
Contenedor "recordatorios"  : Node con permisos de APLICACIÓN (client credentials) → correos 2 veces al día
```

- **Sin backend de negocio:** toda la lógica corre en el navegador con el **token delegado** del usuario.
  Los permisos reales los dan SharePoint (permisos de listas) y Entra ID.
- **Por qué SharePoint REST además de Graph:** Graph no maneja los adjuntos de elementos de lista, y la lista
  oculta de usuarios cambia de nombre según el idioma del sitio (en español no es "User Information List").
- El "tiempo real" es **polling** cada `actualizacionSegundos` (60 s por defecto). No hay webhooks ni Web Push.

### Estructura de carpetas
```
src/
  config.js        ← ÚNICO archivo a editar (JS a propósito: lo leen la app y el script Node)
  config.d.ts      ← tipos de config.js (claves opcionales; evita errores de compilación)
  main.tsx         arranque: CSS Ionic, tema, MSAL → cargarSesion()
  App.tsx          IonSplitPane (menú izquierdo) + rutas protegidas por permiso
  auth/msal.ts     MSAL, scopes, roles del token
  services/
    sesion.ts      estado de sesión (useSyncExternalStore) + permisos()  ← reglas de acceso
    graph.ts       cliente Graph: reintentos 429/503, paginación, caché de sitio/columnas/drives
    sharepoint.ts  cliente REST SharePoint (odata=nometadata)
    flujoReportes.ts   enviar, reenviar, aprobar, rechazar, editar archivo, eliminar (lógico)
    flujoProyectos.ts  asignar responsable/gerente (+ correos)
    exportacion.ts     PDF + borrador de Outlook para el cliente
    almacenamiento.ts  guardado ordenado año/cliente/proyecto/responsable
    vigilancia.ts      polling + notificaciones del sistema
    correo.ts, log.ts, ui.ts (toasts)
  repos/           acceso a datos (se reemplaza por la API C# en el ERP)
    modelos.ts     tipos de dominio (Usuario, Proyecto, Reporte, Movimiento, Adjunto) = futuros DTO
    proyectosRepo, reportesRepo, historialRepo, adjuntosRepo, archivosRepo, usuariosRepo, comun
  pages/           Login, SinAcceso, MisProyectos, Proyecto, PanelGerente, Aprobaciones,
                   Reportes, Exportar, Asignacion, Historial, Diagnostico
  components/      Menu, Pagina, Estatus, VisorPpt, SelectorUsuario, Comunes
  hooks/           useTema (claro/oscuro/sistema), useCargar
  utils/           estatus.ts (catálogo centralizado), fechas.ts (zona horaria, semana ISO), sitio.ts
  theme/           variables.css (marca #a8261f), global.css (responsivo; tablas→tarjetas en móvil)
server/            server.mjs (estáticos + /api/log), logArchivo.mjs
recordatorios/     recordatorios.mjs, programador.mjs, Dockerfile, .env (secretos)
Dockerfile, docker-compose.yml, capacitor.config.ts, vite.config.ts, tsconfig.json
```

## 4. Autenticación y perfiles

- **Entra ID**: registro de app tipo **SPA**; URIs de redirección `http://localhost:8080`, `http://localhost:5173` y la URL `https://` de producción.
- **Scopes delegados:**
  - Graph: `User.Read`, `Sites.ReadWrite.All`, `Mail.Send`.
  - SharePoint: `https://<host>/AllSites.Write`.
  - Opcional: Graph `Sites.Manage.All`, que solo usa el botón "Crear columnas" de Diagnóstico.
- **Roles de aplicación** (claim `roles` del ID token; valores configurables en `config.roles`):

| Permiso (`permisos()`) | Administrador | Aprobador | Gerente | Usuario (Responsable de obra) |
|---|---|---|---|---|
| Ver proyectos | Todos | Todos | Donde es GERENTE | Donde es RESIDENTE (visibles y EN EJECUCION) |
| Enviar / corregir reporte | ✅ | | | ✅ solo los suyos |
| Aprobar / rechazar | ✅ | ✅ | | |
| Editar archivo (subir versión corregida) | ✅ | ✅ | | |
| Ver todos los reportes | ✅ | ✅ | Sus proyectos | — |
| Panel en tiempo real | | | ✅ | |
| Exportar PDF (`exportacion.perfiles`) | ✅ | ✅ | | |
| Guardar en almacenamiento (`almacenamiento.perfiles`) | ✅ | ✅ | | |
| Asignar responsable / gerente | ✅ | | | |
| Borrado lógico | ✅ **solo** | | | |
| Diagnóstico | ✅ | | | |
| Análisis financiero: consulta total, descarga .pptx, exportar CSV/Excel | ✅ | | | |  ← y el perfil **Analista financiero** (`AnalistaFinanciero`), que solo ve esta pantalla |

- El **rol** define qué puede hacer cada quien; las **columnas Persona de PROYECTOS** definen sobre qué proyectos.
- Sin rol → pantalla "Sin acceso". Los cambios de rol requieren cerrar sesión y volver a entrar.
- Las validaciones de permiso están en la UI **y** en los servicios (`exigir(...)`).

## 5. Datos (SharePoint Online)

- Sitio: `https://grupomafa.sharepoint.com/sites/Sistemas` (en español).
- **Llave de relación entre listas: `SEGMENTO`** (único por proyecto). Se normaliza con `normSegmento()`:
  `581,05` y `581.05` cuentan como el mismo valor. En PROYECTOS es Número; en las otras listas puede ser texto.
- Las columnas Persona se leen y escriben como `<Interno>LookupId` (Id del usuario en el sitio, obtenido de
  `/_api/web/siteusers` y `/_api/web/currentuser`).
- Los filtros de Graph usan el header `Prefer: HonorNonIndexedQueriesWarningMayFailRandomly`; si el filtro
  falla, se trae todo y se filtra en memoria.

### PROYECTOS (solo lectura, salvo responsable y gerente)
Claves → nombres internos: `segmento: field_0` (Número), `proyecto: field_2`, `acronimo: Title`, `tipo: field_5`,
`residente: RESIDENTEDEOBRA` (Persona), `gerente: GERENTE` (Persona), `supervisor: SUPERVISORDESEGURIDAD`,
`directivo: DIRECTIVO`, `estatus: ESTATUS`, `visibles: VISIBLES` (SI/NO), `razonSocial: RAZ_x00d3_NSOCIALDELCLIENTE`,
`rfcCliente: RFCDECLIENTE`, `fechaInicio: FECHADEINICIODEPROYECTO`, `fechaConclusion: FECHADECONCLUSI_x00d3_N`,
`poblacion: CIUDAD`, `estado: ESTADO`, `colonia: COLONIA`, `calle: CALLE`, `empresa: EMPRESA`, entre otras.
Estatus de proyecto: `EN EJECUCION, STAND BY, CERRADO, CANCELADO, NO CONCRETADO`.

### REPORTE_SEMANAL_OBRA
`SEGMENTO, AVANCE (0-100), ESTATUS, FECHA_INICIO, FECHA_FINAL, RESPONSABLE_OBRA, GERENTE`, más las columnas nuevas
`SEMANA` (texto, índice, formato ISO `2026-W50`), `COMENTARIOS` (texto multilínea) y `ELIMINADO` (Opción `SI`/`NO`).
- El **.pptx se guarda como "Datos adjuntos"** del elemento (como en Power Apps). Cada envío agrega un adjunto
  nuevo con el prefijo `<semana>_<AAAAMMDD-HHMMSS>_`; los anteriores se conservan.
- Estatus del reporte (claves → texto, centralizados en `utils/estatus.ts`):
  `pendiente: PENDIENTE`, `aprobado: APROBADO`, `rechazado: RECHAZADO`, `finalizado: FINALIZADO`.
  Para cambiar un texto se edita solo `config.valores.reporte`; las claves no se renombran.

### HISTORIAL_AVANCE_DE_OBRA (permiso "solo agregar"; antifalsificación)
`Segmento, NOMBRE_PROYECTO, AVANCE, ESTATUS, RESPONSABLE_OBRA, GERENTE, COMENTARIOS`, más `ACCION` y `REPORTE_ID`.
Valores de ACCION: `ENVIADO, REENVIADO, APROBADO, FINALIZADO, RECHAZADO, ARCHIVO_EDITADO, ELIMINADO, ASIGNACION,
EXPORTADO_PDF, ALMACENADO`.

### Biblioteca de documentos
- Almacenamiento ordenado (raíz configurable):
  `Documentos compartidos/05.APP_STORAGE/<AÑO>/<CLIENTE>/<SEGMENTO_PROYECTO>/<RESPONSABLE>/Reporte_<seg>_<semana>.pptx|.pdf`
- Los links de carpeta se resuelven con Graph `/shares/u!<base64url>/driveItem`. Respaldo: sitio → drives → ruta,
  reconociendo "Documentos compartidos" = "Shared Documents".

## 6. Reglas de negocio

1. El envío se permite **solo jueves y viernes** (`diasEnvio: [4,5]`; zona `America/Mexico_City`). La regla se valida
   también con la **hora del servidor**: el `createdDateTime` o `Modified` que devuelve SharePoint, no el reloj de la PC.
2. Hay **un reporte por proyecto por semana ISO**. Si está PENDIENTE o RECHAZADO se puede reenviar (cada vez con un
   .pptx nuevo). Si está APROBADO o FINALIZADO queda **bloqueado**.
3. Solo el **responsable asignado** en PROYECTOS (o un Administrador) envía. RESPONSABLE_OBRA y GERENTE del reporte
   se toman siempre del proyecto.
4. **Aprobar:** con avance 100 queda **FINALIZADO** (exige casilla de confirmación); con menos queda **APROBADO**.
   Antes de cambiar el estatus se **relee** el reporte, que debe seguir PENDIENTE y sin cambios (`modificado` y `avance`).
5. **Rechazar** exige comentario, que va en COMENTARIOS y en el correo.
6. El avance **puede retroceder** respecto a la semana anterior: se permite, se marca en la UI y queda en el historial
   y en el correo.
7. **Borrado lógico** (`ELIMINADO = SI`), solo el Administrador. La app filtra los eliminados.
8. Envío nuevo: crear elemento → validar día con hora del servidor → adjuntar. Si el adjunto falla, se **deshace** la
   creación (DELETE). Reenvío: PATCH de prueba (`tocarReporte`) para obtener la hora del servidor → adjuntar → actualizar.
9. **Exportar PDF** (reportes APROBADO o FINALIZADO, cada semana, las veces necesarias): el .pptx se copia al
   almacenamiento, se convierte con Graph `GET /drives/{d}/items/{id}/content?format=pdf` y el PDF se sube junto a él.
10. **Correo al cliente: retirado por ahora** (dic 2026). El cliente recibe el PDF por fuera de la app.
11. **Almacenamiento**: automático al aprobar o finalizar (si falla, la aprobación se conserva y se avisa). También
    manual, por renglón o por lote en la pantalla Reportes.
12. **Correos automáticos** (desde el buzón del usuario, `/me/sendMail`):
    - Envío de reporte: a los aprobadores (y al gerente si `notificarGerenteAlEnviar`).
    - Aprobación o rechazo: al responsable y al gerente.
    - Asignación: al responsable nuevo, al anterior y al gerente nuevo.
13. **Recordatorios** (contenedor aparte, permisos de aplicación `Sites.Read.All` y `Mail.Send` limitado al buzón de
    sistemas): lunes a viernes a las 09:00 y 16:00. Se envían a responsables con proyectos sin reporte o con reporte
    RECHAZADO en la semana.
14. **Convención de valores:** los valores que se guardan en SharePoint y los nombres de carpeta y archivo van **sin
    acentos ni caracteres especiales** (`sinEspeciales()`).

**Análisis financiero** (`pages/Analisis.tsx`, `services/exportarDatos.ts`): lee toda REPORTE SEMANAL (`listarTodos`),
filtra por semana ISO o "Lista completa", estatus y texto, descarga el adjunto (o elige versión) y exporta lo que está en
pantalla a CSV (UTF-8 con BOM, separador coma) o a Excel con **exceljs** (carga diferida): título #141414, encabezados
#A8261F, filas alternadas #F7F7F7, estatus con los colores de la app, fechas en hora de México, autofiltro, encabezado
fijo, impresión horizontal y hoja "Resumen" (reportes y avance promedio por estatus).

**Recorrido interactivo (tutorial):** la primera vez que cada usuario entra, se oscurece la pantalla y se ilumina el
componente real del que se habla; el usuario debe **hacerle clic** para avanzar. Los pasos dependen del perfil.
- Modos por paso (`src/tour/pasos.ts`): `clic` (el clic llega al componente real, p. ej. el menú), `simular` (el clic
  se detiene en el recorrido: aprobar, rechazar, enviar, exportar NO se ejecutan) y `ver` (solo ilumina, botón "Entendido").
- Los componentes se marcan con `data-tour="..."`. Si no hay datos (p. ej. sin pendientes), muestra un texto alterno.
- En celular abre y cierra el menú solo. Tiene "Atrás", "Omitir paso", "Saltar recorrido" y Esc.
- Se recuerda por usuario en `localStorage` (`obra.tutorial.v2:<correo>`); se repite con **"Ver tutorial"** en el menú.
  Para que todos lo vuelvan a ver, sube `VERSION` en `src/services/tutorial.ts`.
- Medición: cada recorrido deja en `logs/app-*.log` el evento `tour.completado` o `tour.saltado` (con el paso).

## 7. Configuración (`src/config.js`, tipada en `config.d.ts`)

Bloques principales: `auth`, `sharepoint {hostname, sitePath}`, `urlApp`, `listaUsuariosId`, `roles`,
`correosAprobadores`, `buzonSistemas`, `notificarAprobadorAlEnviar`, `notificarGerenteAlEnviar`, `actualizacionSegundos`,
`registroEnServidor`, `exportacion {urlCarpeta, biblioteca, carpeta, estatus[], perfiles[]}`,
`almacenamiento {activo, urlRaiz, guardarAlAprobar, pdfEnAlmacen, perfiles[]}`, `zonaHoraria`, `diasEnvio`,
`diasRecordatorio`, `valores {visibleSi, eliminadoSi, eliminadoNo, proyectoEnEjecucion, estatusProyecto[], reporte{...},
sinReporte}`, `listas {proyectos|reportes|historial: {nombre, campos{clave: interno}, crear{clave: tipo[:indice]}}}`.

- Los nombres de columna son **nombres internos** de SharePoint (se consultan en `/diagnostico`).
- `crear` admite los tipos `texto`, `notas`, `numero`, `sino` y `opcionSiNo`; el sufijo `:indice` crea la columna indexada.
- Secretos: `recordatorios/.env` (`TENANT_ID`, `CLIENT_ID`, `CLIENT_SECRET`, `BUZON_REMITENTE`). Nunca van en `config.js`.

## 8. Ejecución, despliegue y logs

```bash
docker compose up -d --build            # web en :8080 + recordatorios
docker compose --profile dev up dev     # Vite con recarga en :5173
docker compose build --progress=plain web 2>&1 | grep "error TS"   # ver errores de TypeScript
```
- Dockerfile multi-stage: `npm ci` → `tsc --noEmit && vite build` → imagen final Node con `dist/` y `server/`.
- El build **falla con cualquier error de TypeScript** (`noUnusedLocals`, `noUnusedParameters`, `strict`).
- La PWA requiere **HTTPS** (o `localhost`). MSAL tampoco funciona en `http://IP`; en servidor hace falta un proxy con TLS.
- **Logs**: `logs/app-AAAA-MM-DD.log` (eventos del navegador vía `/api/log` y del servidor) y
  `logs/recordatorios-AAAA-MM-DD.log`. Una línea JSON por evento; retención de 90 días (`LOG_RETENCION_DIAS`).
- `/diagnostico` (solo Administrador) verifica el sitio, las columnas de cada lista, SharePoint REST, los usuarios,
  los roles del token, el destino de los PDF y la raíz del almacenamiento, y crea las columnas faltantes.

## 9. Limitaciones conocidas

- El **visor** usa Office Online (`/_layouts/15/WopiFrame.aspx?...&action=embedview`) y depende de la sesión de
  SharePoint en el navegador: en Safari puede no cargar. Alternativas: los botones "Abrir" y "Descargar".
- Los **adjuntos de lista se abren en solo lectura** en PowerPoint de escritorio (`ms-powerpoint:ofe|u|`). Para
  editarlos: guardar una copia y usar "Subir versión corregida".
- Las **notificaciones del sistema** solo llegan con la app abierta (aunque esté en segundo plano). Recibirlas con la
  app cerrada requiere Web Push con un servidor.
- Quien tiene permiso de edición en las listas puede modificar datos directamente en SharePoint. El historial de
  versiones de SharePoint lo registra, y el ERP lo resolverá con un backend.
- **App nativa (Capacitor):** antes de `npx cap add android|ios` hay que cambiar MSAL por un plugin de autenticación
  nativa de Microsoft y abrir el visor en el navegador del sistema.

## 10. Convenciones para cambios futuros

- Las **reglas de acceso** solo se cambian en `services/sesion.ts → permisos()`; las **reglas de negocio**, en
  `services/flujo*.ts`; el **acceso a datos**, solo en `repos/`.
- Los **catálogos de estatus** se cambian en `config.valores` y `utils/estatus.ts`; nunca se escriben literales en las pantallas.
- Cada pantalla es un `IonPage` envuelto en `components/Pagina.tsx`; las tablas usan `className="tabla"` con `data-etiqueta`
  en cada `<td>` para la vista de tarjetas en móvil.
- Para el equipo, los cambios se entregan como **proyecto completo sin `src/config.js`**, que se descomprime en una carpeta
  limpia y recibe el `config.js` propio. Mezclar archivos sueltos con versiones anteriores ya causó errores de compilación.
- Para la migración al ERP (Ionic + PostgreSQL + C#), `repos/modelos.ts` sirve como base de los DTO, y la lógica de
  `services/flujo*.ts` pasa al backend.
