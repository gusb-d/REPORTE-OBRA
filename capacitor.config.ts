import type { CapacitorConfig } from '@capacitor/cli'

// Fase 1: PWA (no se generan proyectos android/ios todavía).
// Fase 2: `npx cap add android` / `npx cap add ios` usando esta configuración.
const config: CapacitorConfig = {
  appId: 'com.grupomafa.reportesobra',
  appName: 'Reportes de Obra',
  webDir: 'dist'
}

export default config
