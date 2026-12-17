import config from '../config.js'
import { graph } from './graph'

export const escapar = (t: unknown) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function plantilla(titulo: string, cuerpo: string) {
  return `
  <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;border:1px solid #ddd">
    <div style="background:#a8261f;color:#fff;padding:16px 20px;font-size:18px;font-weight:600">${titulo}</div>
    <div style="padding:20px;color:#222;font-size:14px;line-height:1.5">${cuerpo}
      <p style="margin-top:24px"><a href="${config.urlApp}" style="background:#a8261f;color:#fff;padding:10px 16px;text-decoration:none;border-radius:4px">Abrir Reportes de Obra</a></p>
    </div>
    <div style="padding:10px 20px;color:#888;font-size:12px;border-top:1px solid #eee">Mensaje automatico. No respondas a este correo.</div>
  </div>`
}

const destinatarios = (para: (string | undefined | null)[]) =>
  [...new Set(para.filter(Boolean).map((c) => String(c).toLowerCase()))].map((address) => ({ emailAddress: { address } }))

/** Envía un correo desde el buzón del usuario que inició sesión. */
export async function enviarCorreo({ para, asunto, html }: { para: (string | undefined | null)[]; asunto: string; html: string }) {
  const to = destinatarios(para)
  if (!to.length) return
  await graph('/me/sendMail', {
    method: 'POST',
    body: { message: { subject: asunto, body: { contentType: 'HTML', content: plantilla(asunto, html) }, toRecipients: to }, saveToSentItems: true }
  })
}

/** Correos de aprobadores (acepta el formato anterior "aprobador": "correo"). */
export function correosAprobadores(): string[] {
  const c = config as unknown as { correosAprobadores?: string[]; aprobador?: string }
  return c.correosAprobadores?.length ? c.correosAprobadores : c.aprobador ? [c.aprobador] : []
}
