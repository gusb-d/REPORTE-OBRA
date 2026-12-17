# Reportes de Obra v2 — Ionic 9 + React 19 + TypeScript + Capacitor 8 (PWA)

Misma lógica y mismas listas de SharePoint que la versión en Vue; cambia la interfaz y se agregan perfiles,
panel del gerente, avisos en tiempo real y exportación a PDF.

## 1. Perfiles (roles de aplicación en Entra ID)

| Acción | Administrador | Aprobador | Gerente | Usuario (Responsable de obra) |
|---|---|---|---|---|
| Ver proyectos | Todos | Todos | Donde es gerente | Donde es responsable (visibles y en ejecución) |
| Panel en tiempo real + notificaciones | | | ✅ | avisos de sus reportes |
| Enviar / corregir reporte (jue-vie) | ✅ | | | ✅ solo los suyos |
| Aprobar / rechazar | ✅ | ✅ | | |
| Editar archivo (PowerPoint escritorio + subir versión corregida) | ✅ | ✅ | | |
| Ver reportes (filtro estatus y nombre) | Todos | Todos | De sus proyectos | Los suyos en el proyecto |
| Exportar PDF | ✅ | ✅ | | |
| Asignar responsable / gerente | ✅ | | | |
| Borrado lógico | ✅ | | | |
| Diagnóstico | ✅ | | | |

Las reglas están en un solo lugar: `src/services/sesion.ts` → función `permisos()`.

### Crear los roles
1. Entra ID → **Registros de aplicaciones** → tu app → **Roles de aplicación** → **Crear rol de aplicación**.
   Crea 5 roles, tipo de miembro *Usuarios/Grupos*, con estos **Valores** exactos:
   `Administrador`, `Aprobador`, `Gerente`, `Usuario`, `AnalistaFinanciero`.
2. Entra ID → **Aplicaciones empresariales** → tu app → **Usuarios y grupos** → **Agregar asignación**:
   asigna a cada persona (o grupo) su rol. Una persona puede tener varios.
3. Los roles llegan en el token: cada usuario debe **cerrar sesión y volver a entrar** después de asignarlo.

Si alguien entra sin rol, ve la pantalla "Sin acceso".

**Analista financiero** (`AnalistaFinanciero`): solo ve la pantalla **Análisis financiero**. Consulta todos los datos
de REPORTE SEMANAL (solo lectura), descarga los PowerPoint (sin editar) y exporta a **CSV** o **Excel** la semana elegida
o la lista completa (respetando los filtros de estatus y texto). El Excel trae los colores de la app (título oscuro,
encabezados rojos, filas alternadas, estatus de color, filtros, encabezado fijo) y una hoja **Resumen** por estatus.
El Administrador también ve esta pantalla.

## 2. Permisos de API (delegados, con consentimiento de administrador)

| API | Permiso | Para qué |
|---|---|---|
| Microsoft Graph | `User.Read` | Tu nombre y correo |
| Microsoft Graph | `Sites.ReadWrite.All` | Listas y biblioteca de PDF |
| Microsoft Graph | `Mail.Send` | Correos automáticos |
| SharePoint | `AllSites.Write` | Datos adjuntos y usuarios del sitio |
| Microsoft Graph *(opcional)* | `Sites.Manage.All` | Botón "Crear columnas" de Diagnóstico y "Crear lista" del panel de Configuración |
| SharePoint *(opcional)* | `AllSites.FullControl` | Panel de Configuración: grupo de administradores y permisos de la lista `CONFIG_APP` |

## 3. Configuración: `src/config.js`

Copia **tu `config.js` actual** (el de la versión Vue) y agrega estas claves:

```js
  roles: { administrador: 'Administrador', aprobador: 'Aprobador', gerente: 'Gerente', usuario: 'Usuario' },
  correosAprobadores: ['aprobador@grupomafa.com'],   // reemplaza a "aprobador"
  notificarGerenteAlEnviar: true,
  actualizacionSegundos: 60,
  exportacion: { biblioteca: '', carpeta: 'Reportes_Finalizados' },
```
El archivo sigue siendo JavaScript a propósito: así lo leen la app (TypeScript) y el script de recordatorios (Node) sin compilar.

## 4. Ejecutar

```bash
docker compose up -d --build        # http://localhost:8080 + recordatorios
docker compose --profile dev up dev # desarrollo con recarga: http://localhost:5173
```
Redirección en Entra ID (plataforma **SPA**): `http://localhost:8080`, `http://localhost:5173` y tu URL `https://`.

### Instalar como app (PWA)
- **Android / Chrome / Edge:** menú del navegador → *Instalar app*.
- **iPhone (Safari):** Compartir → *Agregar a pantalla de inicio*.
Requiere HTTPS (o localhost).

## 5. Novedades

**Panel de configuración** (`/configuracion`, perfil Administrador): cambia sin tocar el código la URL de la app,
el buzón de Sistemas, los aprobadores que reciben aviso, los días de envío y de recordatorio, las carpetas de PDF
y almacenamiento, y quién tiene cada perfil. Lo guardado ahí **manda sobre `config.js`**; lo técnico (registro de la
app, sitio, listas y columnas) sigue solo en `config.js`.

* **Dónde se guarda:** lista de SharePoint `CONFIG_APP` (`config.configuracion.lista`), con dos elementos en JSON:
  `ajustes` y `perfiles`. SharePoint guarda el historial de versiones: quién cambió qué y cuándo, y se puede restaurar.
* **Perfiles:** se **suman** a los roles de Entra ID. Por defecto administran quienes tienen el rol Administrador en
  Entra ID (Sistemas); para agregar más administradores, dales el perfil Administrador en la pestaña Perfiles.
* **Seguridad:** la app no puede impedir sola que alguien edite una lista (todos tienen `Sites.ReadWrite.All`), lo hace
  SharePoint. El botón **Proteger lista** deja `CONFIG_APP` sin herencia, en Leer para todos, Colaborar para el grupo
  `Admins Reportes Obra` (`config.configuracion.grupoAdmins`) y Control total para los propietarios del sitio. Al dar o
  quitar el perfil Administrador, la persona entra o sale del grupo.
* **Recordatorios:** el script lee `urlApp`, `buzonSistemas`, `listaUsuariosId`, `diasEnvio` y `diasRecordatorio` del
  panel en cada ejecución. `BUZON_REMITENTE` del `.env` sigue mandando sobre el buzón.

Puesta en marcha (una sola vez, con una cuenta de Sistemas que sea propietaria del sitio):

1. En Entra ID, en el registro de la app web, agrega los permisos delegados `Sites.Manage.All` (Graph) y
   `AllSites.FullControl` (SharePoint) y da **consentimiento de administrador**.
2. Agrega a `config.js` la sección `configuracion: { lista: 'CONFIG_APP', grupoAdmins: 'Admins Reportes Obra' }`.
3. Entra a **Configuración** y presiona **Crear lista**: copia los valores actuales de `config.js` y te deja como Administrador.
4. Ve a **Seguridad** y presiona **Proteger lista**. Revisa con **Revisar** que solo el grupo y los propietarios editen.
5. En **Perfiles**, agrega a los demás administradores, aprobadores, gerentes y analistas.

Si no puedes dar `AllSites.FullControl`, haz el paso 4 a mano en SharePoint: Configuración de la lista `CONFIG_APP` ->
Permisos para esta lista -> Dejar de heredar permisos; deja a los miembros del sitio en Leer y crea el grupo
`Admins Reportes Obra` con permiso Colaborar. Después agrega o quita miembros del grupo a mano cuando cambien los administradores.

**Panel del gerente** (`/panel-gerente`): sus proyectos con el estatus del reporte de la semana; se actualiza cada
`actualizacionSegundos`. Cuando un responsable envía o cambia un estatus, aparece un aviso y, si activó
notificaciones, una notificación del sistema. Además recibe correo en cada envío, aprobación y rechazo.
> Las notificaciones del sistema llegan mientras la app está abierta (aunque esté en segundo plano).
> Notificaciones con la app totalmente cerrada (Web Push) requieren un servicio adicional: fase siguiente.

**Avance que retrocede:** se permite. El formulario y la bandeja muestran el avance de la semana anterior y lo marcan;
queda registrado en el historial y en el correo.

**Editar archivo (Aprobador/Administrador):** *Editar en PowerPoint* abre el archivo en PowerPoint de escritorio.
Los datos adjuntos de una lista se abren en solo lectura: guarda una copia, corrige y súbela con
*Subir versión corregida*. Se agrega como adjunto nuevo (`..._EDITADO_...`) y queda en el historial (`ARCHIVO_EDITADO`).

**Exportar PDF** (`/exportar`): reportes **revisados** (APROBADO o FINALIZADO), para mandarlos al cliente cada semana.
Se puede exportar las veces que se necesite. Perfiles y estatus permitidos: `config.js` → `exportacion.perfiles` y
`exportacion.estatus`. Usuario y Gerente solo ven sus proyectos.
1. *Exportar PDF*: toma el .pptx más reciente, Microsoft lo convierte a PDF y se guarda en
   `<biblioteca>/Reportes_Clientes/<segmento>/Reporte_<segmento>_<semana>.pdf` (uno por semana).
Ambas acciones quedan en el historial (`EXPORTADO_PDF`).

**Carpeta propia para los PDF:** pega el link de cualquier carpeta de SharePoint en `exportacion.urlCarpeta`
de `config.js` (sirve el de la barra del navegador o el de *Copiar vínculo*). Los PDF quedan en `<link>/<segmento>/`.
Quien exporta necesita permiso de **Editar** en esa carpeta. Revisa en Diagnóstico la línea "Destino de los PDF".

**Estatus:** todos los textos están en `config.js` → `valores`. El código compara por el *papel* del estatus
(pendiente, aprobado, rechazado, finalizado) usando `src/utils/estatus.ts`, nunca por el texto.

**Almacenamiento ordenado** (`config.almacenamiento`): cada reporte revisado (APROBADO o FINALIZADO) se guarda en
```
05.APP_STORAGE/<AÑO>/<CLIENTE>/<SEGMENTO_PROYECTO>/<RESPONSABLE>/Reporte_<segmento>_<semana>.pptx  (+ .pdf al exportar)
```
- **Automático** al aprobar o finalizar (`guardarAlAprobar`). Si falla, la aprobación sí se guarda y se avisa.
- **Manual** en *Reportes*: ícono de archivo por renglón, o *Guardar revisados en almacenamiento* para todos los de la lista
  (sirve para pasar los reportes anteriores).
- Los **PDF** exportados quedan junto a su .pptx (`pdfEnAlmacen`).
- Nombres de carpeta sin acentos ni caracteres especiales; el responsable es quien lo era esa semana.
- Quien guarda (Aprobador / Administrador) necesita permiso de **Editar** en `05.APP_STORAGE`.
- Cada guardado queda en el historial como `ALMACENADO`. Diagnóstico revisa la línea "Almacenamiento (raíz)".

**Recorrido interactivo (tutorial):** la primera vez que cada usuario entra, se oscurece la pantalla y se ilumina el
componente real del que se habla; el usuario debe **hacerle clic** para avanzar. Los pasos dependen del perfil.
- Modos por paso (`src/tour/pasos.ts`): `clic` (el clic llega al componente real, p. ej. el menú), `simular` (el clic
  se detiene en el recorrido: aprobar, rechazar, enviar, exportar NO se ejecutan) y `ver` (solo ilumina, botón "Entendido").
- Los componentes se marcan con `data-tour="..."`. Si no hay datos (p. ej. sin pendientes), muestra un texto alterno.
- En celular abre y cierra el menú solo. Tiene "Atrás", "Omitir paso", "Saltar recorrido" y Esc.
- Se recuerda por usuario en `localStorage` (`obra.tutorial.v2:<correo>`); se repite con **"Ver tutorial"** en el menú.
  Para que todos lo vuelvan a ver, sube `VERSION` en `src/services/tutorial.ts`.
- Medición: cada recorrido deja en `logs/app-*.log` el evento `tour.completado` o `tour.saltado` (con el paso).

## 6. Estructura (para conocer el código)

```
src/
  config.js               ← configuración (único archivo a editar)
  main.tsx                arranque: estilos, login, sesión
  App.tsx                 rutas y menú lateral (IonSplitPane); qué ve cada perfil
  auth/msal.ts            inicio de sesión Microsoft y roles del token
  services/
    sesion.ts             usuario, roles y permisos()   ← reglas de acceso
    graph.ts              cliente Microsoft Graph
    sharepoint.ts         cliente REST de SharePoint (adjuntos, usuarios)
    flujoReportes.ts      enviar, aprobar, rechazar, editar archivo, eliminar
    flujoProyectos.ts     asignaciones
    exportacion.ts        PDF + borrador de Outlook
    vigilancia.ts         "tiempo real" y notificaciones
    correo.ts, log.ts, ui.ts
  repos/                  acceso a datos (se reemplaza por la API en C# en el ERP)
    modelos.ts            tipos (Proyecto, Reporte, ...) = futuros DTO
  pages/                  una pantalla por archivo
  components/             piezas reutilizables (Menu, Pagina, VisorPpt, ...)
  hooks/                  useTema (claro/oscuro), useCargar
  theme/                  colores y estilos responsivos
server/                   servidor del contenedor + logs
recordatorios/            correos programados (sin cambios)
capacitor.config.ts       listo para la fase nativa
```

## 7. Fase 2: app nativa (cuando se requiera)
```bash
npm i @capacitor/android@^8 @capacitor/ios@^8
npx cap add android && npx cap add ios
npm run build && npx cap sync
```
Antes hay que cambiar el inicio de sesión a un plugin de autenticación nativa de Microsoft
(MSAL no funciona igual dentro del WebView) y abrir el visor en el navegador del sistema.

## 8. SharePoint (igual que antes)
Columnas, índices y permisos de las listas: ver el README de la versión anterior
(SEMANA, COMENTARIOS, ELIMINADO SI/NO, ACCION, REPORTE_ID; HISTORIAL "solo agregar").
El botón **Crear columnas faltantes** de Diagnóstico sigue disponible para el Administrador.
