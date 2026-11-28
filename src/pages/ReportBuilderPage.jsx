import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, FileText, Printer, RotateCcw } from 'lucide-react'
import ReportPaper from '../components/report/ReportPaper.jsx'
import { HeaderBlock, HeatBlock, KpiBlock, MonthlyBlock, NodesBlock, NotesBlock, TimelineBlock, TopBlock, TypesBlock } from '../components/report/ReportBlocks.jsx'
import Link from '../components/ui/Link.jsx'
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from '../components/ui/states.jsx'
import { btn } from '../components/ui/styles.js'
import { useClient } from '../hooks/clients.js'
import { useAsync } from '../hooks/useAsync.js'
import { fetchClientEvents } from '../lib/api.js'
import { describeEvents, filterEvents, previousRange, summarize } from '../lib/aggregate.js'
import { typeStats } from '../lib/deviceType.js'
import { filtersFromQuery, filtersToQuery } from '../lib/filterParams.js'
import { describeFilters, periodText } from '../lib/filterText.js'
import { fmtMonth } from '../lib/format.js'
import { monthBounds, monthlyRows } from '../lib/monthly.js'
import { navigate, qs, useLocation } from '../lib/router.js'

/** Blocos que podem entrar no relatório, na ordem em que aparecem. */
const REPORT_BLOCKS = [
  { id: 'cab', label: 'Cabeçalho (cliente, período, contato)', span: 'full', on: true },
  { id: 'kpi', label: 'Indicadores (4 cartões)', span: 'full', on: true },
  { id: 'tempo', label: 'Eventos ao longo do tempo', span: 'full', on: true },
  { id: 'nos', label: 'Eventos por nó', span: 'half', on: true },
  { id: 'quando', label: 'Quando os eventos acontecem', span: 'half', on: true },
  { id: 'top-fire', label: 'Reincidência: alarme de incêndio (top 10)', span: 'half', on: true },
  { id: 'top-device', label: 'Reincidência: falha de dispositivo (top 10)', span: 'half', on: true },
  { id: 'top-trouble', label: 'Reincidência: falha de sistema (top 10)', span: 'half', on: true },
  { id: 'top-supervisory', label: 'Reincidência: supervisão (top 10)', span: 'half', on: false },
  { id: 'tipos', label: 'Tipos de dispositivo mais problemáticos', span: 'full', on: false },
  { id: 'mensal', label: 'Resumo mensal', span: 'full', on: false },
  { id: 'obs', label: 'Observações (texto livre)', span: 'full', on: false },
]
const DEFAULT_BLOCKS = REPORT_BLOCKS.filter((b) => b.on).map((b) => b.id)

const readNotes = (slug) => {
  try {
    return localStorage.getItem(`sdai-relatorio-obs:${slug}`) ?? ''
  } catch {
    return ''
  }
}

/** Ao entrar, a página vira "modo relatório": impressão em folhas A4 sem margem do navegador. */
function useReportMode() {
  useEffect(() => {
    document.documentElement.classList.add('report-mode')
    return () => document.documentElement.classList.remove('report-mode')
  }, [])
}

export default function ReportBuilderPage({ slug }) {
  useReportMode()
  const { client, loading: clientsLoading } = useClient(slug)
  const { path, query } = useLocation()
  const { data: events, error, loading, reload } = useAsync(() => fetchClientEvents(slug), [slug])
  const queryKey = query.toString()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filters = useMemo(() => filtersFromQuery(query), [queryKey])
  const blocks = useMemo(() => {
    const raw = query.get('blocos')
    return raw === null ? DEFAULT_BLOCKS : raw.split(',').filter((id) => REPORT_BLOCKS.some((b) => b.id === id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey])
  const [notes, setNotes] = useState(() => readNotes(slug))

  const setQuery = (f, nextBlocks = blocks) =>
    navigate(path + qs({ ...filtersToQuery(f), blocos: nextBlocks.join(',') === DEFAULT_BLOCKS.join(',') ? '' : nextBlocks.join(',') || 'nenhum' }), { replace: true, scroll: false })
  const toggleBlock = (id) => setQuery(filters, blocks.includes(id) ? blocks.filter((b) => b !== id) : REPORT_BLOCKS.map((b) => b.id).filter((b) => b === id || blocks.includes(b)))
  const saveNotes = (t) => {
    setNotes(t)
    try {
      localStorage.setItem(`sdai-relatorio-obs:${slug}`, t)
    } catch {
      /* só nesta sessão */
    }
  }

  const bounds = useMemo(() => (events?.length ? describeEvents(events) : null), [events])
  const data = useMemo(() => {
    if (!bounds) return null
    const list = filterEvents(events, filters)
    const summary = summarize(list, filters, bounds)
    const kpiFilters = { ...filters, cats: [] }
    const kpi = summarize(filterEvents(events, kpiFilters), kpiFilters, bounds, 'auto', { withSeries: false })
    const range = previousRange(filters, bounds)
    const prev = range ? summarize(filterEvents(events, kpiFilters, range), kpiFilters, bounds, 'auto', { withSeries: false }) : null
    return { list, summary, kpi, prev, types: typeStats(list, bounds), monthly: monthlyRows(events, { ...filters, from: '', to: '' }) }
  }, [events, filters, bounds])

  if (!client && !clientsLoading) return <ErrorState error={new Error(`Cliente "${slug}" não encontrado.`)} />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (loading || !client) return <PageSkeleton label="Montando o relatório" />
  if (!events.length) {
    return (
      <EmptyState icon={FileText} title={`Ainda não há dados de ${client.name}`}>
        O relatório é montado a partir do histórico importado. Importe um log em Banco de dados.
      </EmptyState>
    )
  }

  const siteNames = Object.fromEntries(client.sites.map((s) => [s.id, s.name]))
  const scope = describeFilters(filters, bounds, { siteNames }).slice(1) // o período já vai em destaque
  const s = data.summary
  const nodes = {
    cab: (
      <HeaderBlock
        client={client}
        title="Relatório de eventos · detecção e alarme de incêndio"
        period={`Período: ${periodText(filters, bounds)}`}
        scope={scope}
        generatedAt={new Date().toLocaleDateString('pt-BR')}
      />
    ),
    kpi: <KpiBlock kpi={data.kpi} prev={data.prev} />,
    tempo: s.total ? <TimelineBlock series={s.series} /> : null,
    nos: s.total ? <NodesBlock nodes={s.nodes} /> : null,
    quando: s.total ? <HeatBlock heat={s.heat} max={s.heatMax} /> : null,
    'top-fire': <TopBlock cat="fire" rows={s.offenders.fire} />,
    'top-device': <TopBlock cat="device" rows={s.offenders.device} />,
    'top-trouble': <TopBlock cat="trouble" rows={s.offenders.trouble} />,
    'top-supervisory': <TopBlock cat="supervisory" rows={s.offenders.supervisory} />,
    tipos: data.types.length ? <TypesBlock rows={data.types} /> : null,
    mensal: <MonthlyBlock rows={data.monthly} />,
    obs: notes.trim() ? <NotesBlock text={notes.trim()} /> : null,
  }
  const sections = REPORT_BLOCKS.filter((b) => blocks.includes(b.id) && nodes[b.id]).map((b) => ({ id: b.id, span: b.span, node: nodes[b.id] }))
  const measureKey = [queryKey, notes, client.logoVersion, client.name, events.length].join('|')

  const monthValue = bounds.months.find((ym) => {
    const r = monthBounds(ym)
    return r.from === filters.from && r.to === filters.to
  })

  return (
    <div className="flex flex-col gap-4">
      <style>{'@media print { @page { size: A4 portrait; margin: 0; } }'}</style>
      <div className="no-print flex flex-col gap-4">
        <PageHeader
          title={`Relatório · ${client.name}`}
          subtitle="Escolha o período e o que entra no relatório. A prévia abaixo é exatamente o que será impresso (A4)."
          actions={
            <>
              <Link to={`/analytics/${slug}${qs(filtersToQuery(filters))}`} className={btn.secondary}>
                <ArrowLeft size={15} aria-hidden="true" /> Abrir no Analytics
              </Link>
              <button type="button" onClick={() => window.print()} className={btn.primary}>
                <Printer size={15} aria-hidden="true" /> Imprimir / PDF
              </button>
            </>
          }
        />

        <section className="grid grid-cols-1 gap-4 rounded-xl border border-line bg-surface p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
              Período
              <select
                value={monthValue ?? (filters.from || filters.to ? 'custom' : '')}
                onChange={(e) => {
                  const v = e.target.value
                  if (v === 'custom') return
                  setQuery({ ...filters, ...(v ? monthBounds(v) : { from: '', to: '' }), tFrom: '', tTo: '' })
                }}
                className="h-9 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-normal text-ink outline-none focus:border-accent"
              >
                <option value="">Todo o histórico</option>
                {!monthValue && (filters.from || filters.to) && <option value="custom">{periodText(filters, bounds)}</option>}
                {[...bounds.months].reverse().map((ym) => (
                  <option key={ym} value={ym}>
                    {fmtMonth(ym)}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
                De
                <input type="date" min={bounds.min} max={filters.to || bounds.max} value={filters.from} onChange={(e) => setQuery({ ...filters, from: e.target.value, tFrom: '' })} className="h-9 rounded-lg border border-line bg-surface px-2 text-[13px] font-normal text-ink" />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
                Até
                <input type="date" min={filters.from || bounds.min} max={bounds.max} value={filters.to} onChange={(e) => setQuery({ ...filters, to: e.target.value, tTo: '' })} className="h-9 rounded-lg border border-line bg-surface px-2 text-[13px] font-normal text-ink" />
              </label>
            </div>
            {scope.length > 0 && (
              <div className="rounded-lg bg-surface-2 p-2.5 text-xs text-ink-2">
                <p className="mb-1 font-medium text-ink">Recorte vindo do Analytics</p>
                <ul className="list-inside list-disc">
                  {scope.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setQuery({ ...filtersFromQuery(new URLSearchParams()), from: filters.from, to: filters.to })}
                  className="mt-1.5 inline-flex items-center gap-1 font-medium text-accent hover:underline"
                >
                  <RotateCcw size={12} aria-hidden="true" /> Usar o cliente inteiro
                </button>
              </div>
            )}
          </div>

          <fieldset>
            <legend className="mb-2 text-xs font-medium text-ink-2">O que entra no relatório</legend>
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {REPORT_BLOCKS.map((b) => (
                <label key={b.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-surface-2">
                  <input type="checkbox" checked={blocks.includes(b.id)} onChange={() => toggleBlock(b.id)} className="size-4 accent-[var(--accent)]" />
                  {b.label}
                </label>
              ))}
            </div>
            {blocks.includes('obs') && (
              <textarea
                value={notes}
                onChange={(e) => saveNotes(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Observações, conclusões e recomendações que vão no fim do relatório…"
                aria-label="Observações do relatório"
                className="mt-2 w-full rounded-lg border border-line bg-surface p-2.5 text-[13px] outline-none focus:border-accent"
              />
            )}
          </fieldset>
        </section>
      </div>

      {sections.length ? (
        <ReportPaper sections={sections} measureKey={measureKey} />
      ) : (
        <p className="no-print rounded-xl border border-dashed border-line p-10 text-center text-sm text-muted">Escolha pelo menos um bloco para o relatório.</p>
      )}
    </div>
  )
}
