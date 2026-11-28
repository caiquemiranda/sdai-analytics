/**
 * Diagramação do relatório em páginas A4.
 *
 * Os blocos ocupam a largura toda ("full") ou meia largura ("half"). Dois blocos
 * de meia largura seguidos dividem a mesma linha; um bloco de meia largura sozinho
 * ocupa a linha inteira, para não deixar metade da página vazia.
 */

/** Agrupa blocos em linhas. @returns {{ key: string, items: object[] }[]} */
export function toRows(sections) {
  const rows = []
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i]
    const next = sections[i + 1]
    if (s.span === 'half' && next?.span === 'half') {
      rows.push({ key: `${s.id}+${next.id}`, items: [s, next] })
      i++
    } else rows.push({ key: s.id, items: [s] })
  }
  return rows
}

/**
 * Distribui as linhas (altura medida em px) em páginas, sem quebrar nenhuma linha.
 * Uma linha maior que a página vai sozinha numa página (e transborda).
 * @param {number[]} heights altura de cada linha
 * @param {number} capacity altura útil da página
 * @param {number} gap espaço entre linhas
 * @returns {number[][]} índices das linhas em cada página
 */
export function packRows(heights, capacity, gap = 0) {
  const pages = []
  let page = []
  let used = 0
  heights.forEach((h, i) => {
    const need = page.length ? gap + h : h
    if (page.length && used + need > capacity) {
      pages.push(page)
      page = []
      used = 0
    }
    used += page.length ? gap + h : h
    page.push(i)
  })
  if (page.length) pages.push(page)
  return pages
}
