import { EMPTY_FILTERS, describeEvents, filterEvents } from './aggregate.js'

export const MONTH_CATS = ['fire', 'device', 'supervisory', 'trouble']

/** Primeiro e último dia de um mês "AAAA-MM". */
export const monthBounds = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` }
}

/**
 * Uma linha por mês (do mais recente para o mais antigo): contagem por categoria,
 * mês anterior para comparação e se o mês é parcial (início/fim do log).
 * `base` aplica filtros extras (tipo, dispositivos excluídos…) antes de contar.
 */
export function monthlyRows(events, base = EMPTY_FILTERS) {
  const b = describeEvents(events)
  const rows = b.months.map((ym) => {
    const r = monthBounds(ym)
    const list = filterEvents(events, { ...base, ...r, tFrom: '', tTo: '' })
    const counts = Object.fromEntries(MONTH_CATS.map((c) => [c, 0]))
    for (const e of list) if (e.cat in counts) counts[e.cat]++
    return { ym, ...r, counts, total: MONTH_CATS.reduce((a, c) => a + counts[c], 0), partial: r.from < b.min || r.to > b.max }
  })
  rows.forEach((row, i) => (row.prev = rows[i - 1] ?? null))
  return rows.reverse()
}
