/**
 * Exporta o conteúdo de um card como PNG pronto para colar em relatório:
 * título, subtítulo, o gráfico/tabela e uma legenda com cliente, recorte e data.
 *
 * O conteúdo é clonado num quadro fora da tela, sempre no tema claro (o relatório
 * é impresso em papel branco), sem botões nem controles (.no-print).
 */
export async function exportCardImage(body, { title, subtitle, caption = [], fileName = 'grafico', scale = 2 }) {
  const frame = document.createElement('div')
  frame.className = 'export-light'
  // conteúdo com rolagem horizontal (mapa de calor, tabelas) sai inteiro na imagem
  const scrollers = [...body.querySelectorAll('*')].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== 'visible')
  const inner = Math.max(body.getBoundingClientRect().width, ...scrollers.map((n) => n.scrollWidth + (body.clientWidth - n.clientWidth)))
  const width = Math.max(560, Math.ceil(inner) + 48)
  Object.assign(frame.style, {
    position: 'fixed',
    left: '-20000px',
    top: '0',
    width: `${width}px`,
    padding: '20px 24px 16px',
    background: '#ffffff',
    color: 'var(--ink)',
    fontFamily: 'var(--font-sans)',
    boxSizing: 'border-box',
  })

  const h = document.createElement('div')
  h.innerHTML = '<p style="margin:0;font-size:16px;font-weight:600"></p><p style="margin:2px 0 0;font-size:12px;color:var(--muted)"></p>'
  h.children[0].textContent = title
  if (subtitle) h.children[1].textContent = subtitle
  else h.children[1].remove()
  frame.append(h)

  const clone = body.cloneNode(true)
  clone.querySelectorAll('.no-print, button[aria-label="Fechar"]').forEach((n) => n.remove())
  clone.querySelectorAll('*').forEach((n) => {
    if (n.classList.contains('overflow-x-auto') || n.classList.contains('overflow-auto')) n.style.overflow = 'visible'
  })
  clone.style.marginTop = '12px'
  frame.append(clone)

  if (caption.length) {
    const foot = document.createElement('p')
    Object.assign(foot.style, { margin: '12px 0 0', paddingTop: '8px', borderTop: '1px solid var(--line)', fontSize: '11px', color: 'var(--muted)', lineHeight: '1.45' })
    foot.textContent = caption.join(' · ')
    frame.append(foot)
  }

  document.body.append(frame)
  try {
    const { toPng } = await import('html-to-image') // só carrega quando alguém exporta
    // o quadro fica fora da tela só no documento; na imagem ele volta para a origem
    const url = await toPng(frame, {
      pixelRatio: scale,
      backgroundColor: '#ffffff',
      cacheBust: true,
      width: frame.offsetWidth,
      height: frame.offsetHeight,
      style: { position: 'static', left: '0', top: '0' },
    })
    const a = Object.assign(document.createElement('a'), { href: url, download: `${safeName(fileName)}.png` })
    document.body.append(a)
    a.click()
    a.remove()
  } finally {
    frame.remove()
  }
}

/** Nome de arquivo seguro: "Eventos por nó · Planta Demo" → "eventos-por-no-planta-demo". */
export const safeName = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'grafico'
