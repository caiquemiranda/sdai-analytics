import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { packRows, toRows } from '../../lib/reportLayout.js'

const GAP = 14 // px entre linhas de blocos

function Row({ row }) {
  if (row.items.length === 1) return <div className="report-block">{row.items[0].node}</div>
  return (
    <div className="grid grid-cols-2 gap-4">
      {row.items.map((s) => (
        <div key={s.id} className="report-block min-w-0">
          {s.node}
        </div>
      ))}
    </div>
  )
}

/**
 * Folhas A4 do relatório. Os blocos são renderizados uma vez fora da tela para
 * medir a altura, e então distribuídos em páginas sem cortar nenhum bloco.
 * Na impressão cada folha vira uma página (sem margens do navegador, sem cabeçalho
 * e rodapé dele); na tela as folhas aparecem como prévia.
 * @param {{ sections: { id: string, span: 'full'|'half', node: React.ReactNode }[], measureKey: string }} props
 *   measureKey: muda quando o conteúdo muda (refaz a medição).
 */
export default function ReportPaper({ sections, measureKey }) {
  const rows = useMemo(() => toRows(sections), [sections])
  const measureRef = useRef(null)
  const probeRef = useRef(null)
  const [pages, setPages] = useState(null)

  useLayoutEffect(() => {
    const box = measureRef.current
    if (!box) return
    const measure = () => {
      const heights = [...box.children].map((el) => el.getBoundingClientRect().height)
      const capacity = probeRef.current.getBoundingClientRect().height
      setPages(packRows(heights, capacity, GAP))
    }
    measure()
    // fontes e imagens (logo) podem mudar a altura depois do 1º desenho
    const ro = new ResizeObserver(measure)
    for (const el of box.children) ro.observe(el)
    return () => ro.disconnect()
  }, [measureKey, rows.length])

  return (
    <>
      {/* medição: mesma largura útil da folha, invisível */}
      <div aria-hidden="true" className="export-light report-measure">
        <div ref={probeRef} className="report-probe" />
        <div ref={measureRef} className="report-content">
          {rows.map((r) => (
            <Row key={r.key} row={r} />
          ))}
        </div>
      </div>

      <div className="report-pages export-light">
        {(pages ?? [rows.map((_, i) => i)]).map((idx, p) => (
          <article key={p} className="report-sheet" aria-label={`Página ${p + 1}`}>
            <div className="report-content" style={{ display: 'flex', flexDirection: 'column', gap: GAP }}>
              {idx.map((i) => rows[i] && <Row key={rows[i].key} row={rows[i]} />)}
            </div>
          </article>
        ))}
      </div>
    </>
  )
}
