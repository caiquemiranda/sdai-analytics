import { CATEGORIES } from './classify.js'
import { typeLabel } from './deviceType.js'
import { fmtNode } from './format.js'

const br = (day) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '')
// "DF · Detector de fumaça" → "DF (Detector de fumaça)": o "·" já separa as partes da legenda
const typeInText = (code) => typeLabel(code).replace(/^(\S+) · (.+)$/, '$1 ($2)')
const list = (items, max = 4) => (items.length > max ? `${items.slice(0, max).join(', ')} e mais ${items.length - max}` : items.join(', '))

/** Período do recorte por extenso: "01/03/2026 a 31/03/2026", com hora quando houver. */
export function periodText(f, bounds) {
  const from = f.from || bounds?.min
  const to = f.to || bounds?.max
  if (!from && !to) return 'todo o histórico'
  const a = `${br(from)}${f.from && f.tFrom ? ` ${f.tFrom}` : ''}`
  const b = `${br(to)}${f.to && f.tTo ? ` ${f.tTo}` : ''}`
  const all = !f.from && !f.to ? 'todo o histórico, ' : ''
  return a === b ? `${all}${a}` : `${all}${a} a ${b}`
}

/**
 * Recorte dos filtros em frases curtas, para legendas de imagem e cabeçalho de relatório.
 * @returns {string[]} ex.: ['Período: 01/03/2026 a 31/03/2026', 'Tipo: DF (Detector de fumaça)', 'Excluídos da análise: 4:M1-12-0']
 */
export function describeFilters(f, bounds, { siteNames = {} } = {}) {
  const out = [`Período: ${periodText(f, bounds)}`]
  if (f.sites?.length) out.push(`Site: ${list(f.sites.map((s) => siteNames[s] ?? `Site ${s}`))}`)
  if (f.cats?.length) out.push(`Categoria: ${list(f.cats.map((c) => CATEGORIES[c]?.label ?? c))}`)
  if (f.types?.length) out.push(`Tipo: ${list(f.types.map(typeInText))}`)
  if (f.nodes?.length) out.push(`${list(f.nodes.map(fmtNode))}`)
  if (f.devs?.length) out.push(`Dispositivo: ${list(f.devs)}`)
  if (f.excl?.length) out.push(`Excluídos da análise: ${list(f.excl)}`)
  if (f.states?.length) out.push(`Estado: ${list(f.states)}`)
  if (f.search) out.push(`Busca: “${f.search}”`)
  if (f.hideInfo === false) out.push('Inclui eventos operacionais')
  return out
}
