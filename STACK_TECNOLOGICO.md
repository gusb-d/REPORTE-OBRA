# Stack tecnológico: módulos web de Grupo MAFA

> Contexto para generar módulos nuevos con el mismo stack, estructura y convenciones.
> Solo describe tecnologías y patrones; no incluye reglas de negocio.

## 1. Tecnologías y versiones

| Capa | Tecnología | Versión | Notas |
|---|---|---|---|
| UI | Ionic Framework (`@ionic/react`, `@ionic/core`) | 9.0.x | Modo forzado `md` |
| Librería | React / React DOM | 19.x | Solo componentes de función y hooks |
| Ruteo | `react-router` / `react-router-dom` | **6.30.x** | Ionic 9 no soporta React Router 7 |
| Integración del ruteo | `@ionic/react-router` | 9.0.x | `IonReactRouter` + `IonRouterOutlet` |
| Íconos | ionicons | 8.x | Importación individual: `import { xOutline } from 'ionicons/icons'` |
| Lenguaje | TypeScript | ~5.9 | `strict`, `noUnusedLocals`, `noUnusedParameters`, `allowJs` |
| Build | Vite + `@vitejs/plugin-react` | 8.x / 6.x | El build corre `tsc --noEmit && vite build` |
| PWA | `vite-plugin-pwa` (Workbox 7) | 2.x | `registerType: 'autoUpdate'` |
| Nativo | Capacitor core / cli | **8.x** | Instalado sin plataformas (fase PWA) |
| Autenticación | `@azure/msal-browser` | **4.x** | Redirect flow, caché en `localStorage` |
| Excel | `exceljs` | 4.4.x | Exportación con estilos; se carga con `import()` diferido (no pesa en el arranque) |
| APIs | Microsoft Graph v1.0 + SharePoint REST (`/_api`) | — | Tokens delegados del usuario |
| Servidor | Node.js | 22 (`node:22-alpine`) | Módulo `http` nativo, sin dependencias |
| Contenedores | Docker + Docker Compose | — | Build multi-stage |

**Versiones fijadas a propósito:**
- **React Router 6**, porque Ionic 9 no soporta la versión 7.
- **Capacitor 8** y no 9, por estabilidad y menos requisitos (Xcode, Node).
- **MSAL Browser 4** y no 5, porque la v5 exige un "redirect bridge" y la v4 ya funciona en el tenant.

**Sucesor:** ERP con Ionic + PostgreSQL + C#. Los módulos se separan en capas para que, al migrar, solo cambie el acceso a datos.

## 2. Dependencias base (`package.json`)

```json
{
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@azure/msal-browser": "^4.30.0",
    "@capacitor/core": "^8.6.3",
    "exceljs": "^4.4.0",
    "@ionic/react": "^9.0.15",
    "@ionic/react-router": "^9.0.15",
    "ionicons": "^8.1.1",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "react-router": "^6.30.6",
    "react-router-dom": "^6.30.6"
  },
  "devDependencies": {
    "@capacitor/cli": "^8.6.3",
    "@types/react": "^19.3.3",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.1",
    "typescript": "~5.9",
    "vite": "^8.4.2",
    "vite-plugin-pwa": "^2.0.0"
  }
}
```

## 3. Configuración de TypeScript (`tsconfig.json`)

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable", "WebWorker"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "allowJs": true,
    "checkJs": false,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vite/client", "vite-plugin-pwa/client"]
  },
  "include": ["src"]
}
```
- Cualquier error de tipos **rompe el build en Docker**, incluidas las variables o imports sin usar.
- Las propiedades CSS de Ionic en `style` se escriben con un cast: `style={{ '--width': '...' } as CSSProperties}`.

## 4. Estructura de carpetas

```
src/
  config.js        configuración editable (JS: también la lee Node sin compilar)
  config.d.ts      tipos de config.js (claves opcionales para que el build no falle)
  main.tsx         CSS de Ionic, tema, setupIonicReact, render, login → sesión
  App.tsx          IonApp + IonSplitPane (menú izquierdo) + rutas protegidas
  auth/            MSAL: login, logout, obtenerToken(scopes), roles del token
  services/        lógica: sesión y permisos, clientes de API, flujos de negocio, logs, avisos
  repos/           acceso a datos (lo único que cambia al migrar a la API C#)
    modelos.ts     tipos de dominio = futuros DTO
  pages/           una pantalla por archivo (cada una es un IonPage)
  components/      Menu, Pagina, Estatus, selectores, visores, etc.
  hooks/           useTema, useCargar
  utils/           fechas/zona horaria, catálogos, helpers de sitio
  theme/           variables.css (colores), global.css (layout responsivo)
server/            servidor Node (estáticos + /api/log) y escritor de logs
public/            íconos de la PWA (svg, 192, 512)
Dockerfile, docker-compose.yml, vite.config.ts, tsconfig.json, capacitor.config.ts
```

**Capas y responsabilidades:**

| Capa | Qué contiene | Qué no debe hacer |
|---|---|---|
| `pages/` | UI, estado de la pantalla, llamadas a `services/` | Llamar APIs directamente |
| `services/flujo*.ts` | Reglas de negocio, validaciones, permisos (`exigir`), historial, correos | Conocer columnas o URLs |
| `repos/` | Traducir entre la API y los tipos de `modelos.ts` | Tener reglas de negocio |
| `services/sesion.ts` | Usuario, roles y `permisos()`, único lugar para las reglas de acceso | — |

## 5. Autenticación (Entra ID + MSAL)

- Registro de app de tipo **SPA**. URIs de redirección: `http://localhost:8080`, `http://localhost:5173` y la URL `https://` de producción.
- `redirectUri` vacío en config hace que se use `window.location.origin`.
- Un token por recurso:
  - **Graph:** `User.Read`, `Sites.ReadWrite.All`, `Mail.Send`, `Mail.ReadWrite`.
  - **SharePoint REST:** `https://<tenant>.sharepoint.com/AllSites.Write`.
  - **Permisos elevados** (por ejemplo `Sites.Manage.All`): se piden solo al usarlos, con `obtenerToken(SCOPES_ADMIN)`.
- `obtenerToken(scopes)` usa `acquireTokenSilent`; ante `InteractionRequiredAuthError`, hace `acquireTokenRedirect`.
- **Perfiles:** roles de aplicación de Entra ID, que llegan en el claim `roles` del ID token. Se asignan en *Aplicaciones empresariales → Usuarios y grupos*.
- **Estado de sesión:** store fuera de React con `useSyncExternalStore`, para que tanto los servicios como los componentes lo lean.

```ts
// Patrón de permisos (services/sesion.ts)
export function permisos(s = sesionActual()) {
  const { administrador: adm, aprobador: apr } = s.roles
  return { algunRol: adm || apr /* ... */, aprobar: adm || apr, eliminar: adm }
}
```

## 6. Clientes de API

### Microsoft Graph (`services/graph.ts`)
- `graph<T>(ruta, { method, body, headers, raw, scopes })`. Con `body` JSON pone `Content-Type` automáticamente; con `Blob` o `ArrayBuffer` lo manda en binario.
- Reintenta en **429 y 503** respetando `Retry-After`, hasta 4 intentos.
- Los errores se lanzan como `ErrorApi(mensaje, status)` y se registran en el log.
- `graphTodo<T>(ruta)` recorre las páginas con `@odata.nextLink`.
- Header `Prefer: HonorNonIndexedQueriesWarningMayFailRandomly` para filtrar listas por columnas no indexadas.
- Guarda en caché el id del sitio, las columnas por lista y los drives (bibliotecas).

### SharePoint REST (`services/sharepoint.ts`)
- `sp<T>(ruta, { method, body, como: 'json' | 'blob' })` sobre `https://<host><sitio>/_api` con `Accept: application/json;odata=nometadata`.
- Se usa para lo que Graph no cubre:
  - "Datos adjuntos" de elementos de lista (`/items(id)/AttachmentFiles`).
  - Usuarios del sitio (`/web/siteusers`, `/web/currentuser`), porque el nombre de la lista oculta cambia con el idioma del sitio.
- Los textos dentro de `'...'` se escapan con `literal()`.

### Patrones de SharePoint vía Graph
- **Elementos de lista:** `/sites/{id}/lists/{titulo}/items?expand=fields&$top=500&$filter=fields/X eq 'v'`. Si el filtro falla, se trae todo y se filtra en memoria.
- **Columnas Persona:**
  - Se leen como `<Interno>LookupId` y el nombre se resuelve con los usuarios del sitio.
  - Se escriben enviando `{ '<Interno>LookupId': '<id>' }`.
- **Archivos:**
  - Subida simple de hasta 4 MB con `PUT .../root:/{ruta}:/content`. Si pesa más, `createUploadSession` y bloques de 10 MiB (múltiplos de 320 KiB).
- **Conversión a PDF:** `GET /drives/{d}/items/{id}/content?format=pdf`.
- **Resolver un link de carpeta:** `GET /shares/u!{base64url(link)}/driveItem`.
- **Correo:**
  - Envío directo con `POST /me/sendMail`.
  - Borrador editable con `POST /me/messages` y luego abrir su `webLink`.
  - Adjuntos de más de 3 MB en un borrador: `attachments/createUploadSession` con bloques de 3 MB.

## 7. Interfaz (Ionic + React)

- **Layout:** `IonSplitPane when="lg"` con `IonMenu` a la izquierda (fijo en escritorio, ☰ en móvil; ancho 260 px). Cada pantalla se envuelve en `components/Pagina.tsx`, que trae:
  - `IonHeader` con `IonMenuButton`, título, subtítulo y acciones;
  - `IonProgressBar` mientras carga;
  - `IonRefresher` (jalar para actualizar).
- **Rutas (RR6):** `<Route path="/x" element={<Protegida si={permiso}><Pantalla/></Protegida>} />` dentro de `IonRouterOutlet`, y `<Route path="*" element={<Navigate to="/" replace/>} />`. Para navegar, usar `useIonRouter().push()` o `routerLink`; nunca `window.location`.
- **Datos asíncronos:** hook `useCargar(fn, deps)` → `{ datos, cargando, recargar }`. Los errores se muestran como aviso automáticamente.
- **Avisos:** `aviso(texto, 'ok' | 'error' | 'info')` y `avisoError(e)` desde cualquier servicio; un componente global los muestra con `useIonToast`.
- **Confirmaciones:** `useIonAlert` (con `inputs` para pedir motivo). **Formularios** en `IonModal` con `IonInput` y `IonTextarea` (`labelPlacement="stacked"`).
- **Tablas responsivas:** `<table className="tabla">` con `data-etiqueta="Campo"` en cada `<td>`; en menos de 768 px cada renglón se muestra como tarjeta.
- **Rejillas:** clases `rejilla tarjetas` (auto-fill de 280 px), `rejilla dos`, `bandeja` (lista + detalle) y `fila` (flex con wrap).

## 8. Tema y estilo

- CSS de Ionic: `core`, `normalize`, `structure`, `typography`, `padding`, `flex-utils`, `display` y `palettes/dark.class.css`.
- **Modo claro, oscuro o del sistema:** el hook `useTema` agrega o quita la clase `ion-palette-dark` en `<html>`, guarda la elección en `localStorage` y escucha `prefers-color-scheme`.
- **Color de marca:** `--ion-color-primary: #a8261f`; en oscuro, `#e5544b`. Fuente: Segoe UI / system-ui.
- Para que el modo oscuro funcione, usar siempre las variables de Ionic (`--ion-background-color-step-50/150`, `--ion-color-medium`, `--ion-text-color`) y no colores fijos.
- **Login:** botón "Iniciar sesión con Microsoft" con el logo oficial de 4 cuadros (SVG), según las guías de marca de Microsoft.

## 9. PWA y Capacitor

- `vite-plugin-pwa` genera el manifest (nombre, `theme_color`, íconos de 192 y 512, `maskable`) y el service worker de Workbox.
- La caché solo guarda la app (`js, css, html, svg, png, woff2`). `/api/*` va en `navigateFallbackDenylist`; **los datos nunca se guardan en caché**.
- Requiere **HTTPS** o `localhost`, tanto para instalar la PWA como para MSAL.
- **Capacitor 8 (fase nativa):** `capacitor.config.ts` con `webDir: 'dist'`. Antes de `npx cap add android|ios` hay que cambiar MSAL por un plugin de autenticación nativa de Microsoft (MSAL no funciona igual en el WebView) y abrir los visores web en el navegador del sistema.

## 10. Servidor, contenedores y logs

- `server/server.mjs` (Node 22, sin dependencias):
  - Sirve `dist/` con *fallback* a `index.html` para las rutas de React.
  - Pone caché `immutable` en `/assets/*` y `no-cache` en lo demás.
  - Bloquea el *path traversal*.
  - `POST /api/log` (máx. 32 KB, 20 eventos por lote, 120 por minuto por IP) y `GET /salud`.
- `server/logArchivo.mjs` escribe un archivo por día (`<prefijo>-AAAA-MM-DD.log`), una línea JSON por evento, con retención por `LOG_RETENCION_DIAS` (90).
- **Logs del cliente:** `log.info|aviso|error(evento, datos)` envía lotes a `/api/log` (`keepalive`). Nunca se registran tokens ni contenido de archivos.
- **Dockerfile multi-stage:**
  1. `node:22-alpine`: `npm ci` → `npm run build`.
  2. `node:22-alpine` con `dist/` y `server/`, usuario `node`, `EXPOSE 8080` y `HEALTHCHECK /salud`.
- **docker-compose:**
  - servicio `web` (8080, volumen `./logs`);
  - servicios programados aparte cuando haga falta (Node con permisos de aplicación y `env_file` de secretos);
  - perfil `dev` con Vite en el puerto 5173.
- **Tareas programadas sin usuario:** permisos de aplicación (client credentials) y un programador en Node que revisa la hora en la zona configurada; no se usa cron. Si se usa `Mail.Send` de aplicación, se limita con `New-ApplicationAccessPolicy`.

## 11. Configuración

- `src/config.js` es **JavaScript** con `export default {}`. Lo importan la app (TS) y los scripts de Node.
- `src/config.d.ts` declara su forma. Las claves opcionales llevan `?` y el código les da un valor por defecto, para que una clave faltante no rompa el build.
- Secretos solo en `.env` del servicio que los usa (`TENANT_ID`, `CLIENT_ID`, `CLIENT_SECRET`), nunca en `config.js` ni en el frontend.
- **Zona horaria:** `America/Mexico_City`. Fechas con `Intl.DateTimeFormat`. Las fechas sin hora se guardan a mediodía local (`T18:00:00Z`) para que no se recorran de día. La semana se maneja con el formato ISO `AAAA-Www`.

## 12. Convenciones

- **Idioma:** español en UI, código, variables, comentarios y mensajes de commit.
- **Valores guardados** en SharePoint y nombres de carpeta o archivo **sin acentos ni caracteres especiales** (helper `sinEspeciales()`).
- **Catálogos** (estatus, etc.) centralizados en config + `utils/`; nunca como literales en las pantallas.
- **Permisos:** se validan en la UI (mostrar u ocultar) **y** en los servicios (`exigir(permiso)`).
- **Entrega de cambios:** proyecto completo sin `src/config.js` ni `.env`, que se descomprime en una carpeta limpia. No mezclar archivos sueltos con versiones anteriores.
- **Antes de entregar:** `tsc --noEmit` y `vite build` sin errores.
