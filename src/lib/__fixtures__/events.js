// Eventos sintéticos já enriquecidos (a categoria vem da regra real de classificação).
import { enrich } from '../parser.js'

export const MIN = 60000
export const HOUR = 60 * MIN
export const T = (iso) => Date.parse(iso + 'Z')
let id = 0
export const ev = (iso, dev, state, type = 'SMOKE DETECTOR', extra = {}) =>
  enrich({ id: ++id, ts: T(iso), node: +(/^(\d+)/.exec(dev)?.[1] ?? 0), desc: `${dev} DISPOSITIVO ${dev}`, type, state, detail: '', ...extra })
