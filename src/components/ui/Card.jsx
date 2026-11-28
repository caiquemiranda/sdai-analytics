import { useRef, useState } from 'react'
import { BarChart3, ImageDown, Loader2, Table2 } from 'lucide-react'
import { useExport } from './exportContext.js'
import { exportCardImage, safeName } from '../../lib/exportImage.js'

/** Botão "Imagem": baixa o conteúdo do card como PNG com título e legenda. */
function ExportButton({ target, title, subtitle }) {
  const ctx = useExport()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (!ctx) return null
  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      await exportCardImage(target.current, { title, subtitle, caption: ctx.caption, fileName: `${ctx.file}-${safeName(title)}` })
    } catch {
      setError('Não foi possível gerar a imagem')
    } finally {
      setBusy(false)
    }
  }
  return (
    <button
      type="button"
      onClick={run}
      disabled={busy}
      title={error ?? 'Baixar como imagem (PNG) com título e legenda, para incluir no relatório'}
      className="no-print inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-xs font-medium text-ink-2 hover:bg-surface-2 disabled:opacity-60"
    >
      {busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <ImageDown size={13} aria-hidden="true" />}
      {error ? 'Erro' : 'Imagem'}
    </button>
  )
}

/**
 * Card padrão. `exportable` mostra o botão "Imagem" (quando a página fornece o
 * contexto de exportação); `exportSubtitle` substitui o subtítulo na imagem
 * (sem instruções de clique, que não fazem sentido no papel).
 */
export function Card({ title, subtitle, actions, children, className = '', exportable = false, exportSubtitle }) {
  const body = useRef(null)
  const exportBtn = exportable && <ExportButton target={body} title={title} subtitle={exportSubtitle ?? subtitle} />
  return (
    <section className={`print-break min-w-0 rounded-xl border border-line bg-surface ${className}`}>
      {(title || actions || exportBtn) && (
        <header className="flex flex-wrap items-start justify-between gap-2 px-5 pt-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {(actions || exportBtn) && (
            <div className="flex flex-wrap items-center gap-2">
              {actions}
              {exportBtn}
            </div>
          )}
        </header>
      )}
      <div ref={body}>{children}</div>
    </section>
  )
}

/** Cartão de gráfico com alternância gráfico ⇄ tabela (equivalente acessível). */
export function ChartCard({ title, subtitle, exportSubtitle, legend, chart, table, toolbar, className = '' }) {
  const [view, setView] = useState('chart')
  return (
    <Card
      title={title}
      subtitle={subtitle}
      exportSubtitle={exportSubtitle}
      exportable
      className={className}
      actions={
        (table || toolbar) && (
          <div className="flex flex-wrap items-center gap-2">
            {toolbar}
            {table && (
          <button
            type="button"
            onClick={() => setView((v) => (v === 'chart' ? 'table' : 'chart'))}
            className="no-print inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-xs font-medium text-ink-2 hover:bg-surface-2"
          >
            {view === 'chart' ? <Table2 size={13} aria-hidden="true" /> : <BarChart3 size={13} aria-hidden="true" />}
            {view === 'chart' ? 'Ver tabela' : 'Ver gráfico'}
          </button>
            )}
          </div>
        )
      }
    >
      {legend && view === 'chart' && <div className="px-5 pt-3">{legend}</div>}
      <div className="px-3 pb-4 pt-2 sm:px-5">{view === 'chart' ? chart : table}</div>
    </Card>
  )
}

export function Legend({ items }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  )
}
