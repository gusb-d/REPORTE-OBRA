import { nombreUsuario } from './usuariosRepo'
import type { Columna } from '../services/graph'
import type { Usuario } from './modelos'

type Campos = Record<string, unknown>

/** Valor legible de un campo (texto, número, opción, búsqueda o persona). */
export function valor(f: Campos, interno?: string): string {
  if (!interno) return ''
  const v = f[interno]
  if (v === undefined || v === null) {
    const lk = f[interno + 'LookupId']
    return lk ? nombreUsuario(Number(lk)) || String(lk) : ''
  }
  if (Array.isArray(v)) return v.map((x) => (x as { LookupValue?: string })?.LookupValue ?? String(x)).join(', ')
  if (typeof v === 'object') return String((v as { LookupValue?: string; Label?: string }).LookupValue ?? (v as { Label?: string }).Label ?? '')
  return String(v)
}

/**
 * SEGMENTO es la llave entre listas. Se normaliza para que coincida aunque
 * en una lista sea número (581.05) y en otra texto ("581,05" o " 584 ").
 */
export function normSegmento(v: unknown): string {
  if (v === null || v === undefined) return ''
  const t = String(v).trim()
  const n = t.replace(',', '.')
  return n !== '' && !Number.isNaN(Number(n)) ? String(Number(n)) : t
}

const esNumerica = (c?: Columna) => !!(c && (c.number || c.currency))

export function segmentoParaColumna(cols: Record<string, Columna>, interno: string, segmento: string) {
  const s = normSegmento(segmento)
  return esNumerica(cols[interno]) ? Number(s) : s
}

export function filtroSegmento(cols: Record<string, Columna>, interno: string, segmento: string) {
  const s = normSegmento(segmento)
  if (esNumerica(cols[interno])) return `fields/${interno} eq ${Number(s)}`
  return [...new Set([s, s.replace('.', ',')])].map((x) => `fields/${interno} eq '${x.replace(/'/g, "''")}'`).join(' or ')
}

export function idPersona(f: Campos, interno?: string): number | null {
  const v = interno ? f[interno + 'LookupId'] : null
  return v ? Number(v) : null
}

export function nombrePersona(f: Campos, interno?: string): string {
  const id = idPersona(f, interno)
  return id ? nombreUsuario(id) : String((interno && f[interno]) ?? '')
}

/** Columna Persona -> XxxLookupId; columna texto -> nombre. */
export function escribirPersona(campos: Campos, cols: Record<string, Columna>, interno: string | undefined, usuario: Usuario | null) {
  if (!interno || !usuario) return
  if (cols[interno]?.personOrGroup) campos[interno + 'LookupId'] = String(usuario.id)
  else campos[interno] = usuario.nombre
}

export function asegurarTitulo(campos: Campos, cols: Record<string, Columna>, texto: string) {
  if (cols.Title && campos.Title === undefined) campos.Title = String(texto).slice(0, 255)
}

export const esVerdadero = (v: unknown) =>
  v === true || v === 1 || ['TRUE', 'SI', 'YES'].includes(String(v ?? '').trim().toUpperCase())
