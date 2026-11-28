import { useMemo } from 'react'
import { ArrowRight, CalendarRange, ChevronLeft, ChevronRight, FileText } from 'lucide-react'
import KpiRow from '../components/KpiRow.jsx'
import { NodeChart, NodeTable } from '../components/charts/NodeChart.jsx'
import { TimelineChart, TimelineLegend, TimelineTable } from '../components/charts/TimelineChart.jsx'
import { Card, ChartCard } from '../components/ui/Card.jsx'
import ClientLogo from '../components/ui/ClientLogo.jsx'
import Link from '../components/ui/Link.jsx'
import { CAT_UI } from '../components/ui/categoryUi.js'
import { ExportContext } from '../components/ui/exportContext.js'
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from '../components/ui/states.jsx'
import { btn } from '../components/ui/styles.js'
import { useClient } from '../hooks/clients.js'
import { useAsync } from '../hooks/useAsync.js'
import { fetchClientEvents } from '../lib/api.js'
import { EMPTY_FILTERS, describeEvents, filterEvents, filtersForRange, summarize } from '../lib/aggregate.js'
import { CATEGORIES } from '../lib/classify.js'
import { typeStats } from '../lib/deviceType.js'
import { filtersToQuery } from '../lib/filterParams.js'
import { fmtInt, fmtMonth } from '../lib/format.js'
import { monthBounds } from '../lib/monthly.js'
import { navigate, qs } from '../lib/router.js'

const RELEVANT = ['fire', 'device', 'supervisory', 'trouble']
const shiftMonth = (ym, n) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

/**
 * Resumo de um mês (dashboard simples): os 4 indicadores contra o mês anterior,
 * eventos por dia, onde concentrou e os pontos que mais apareceram. Cada número
 * leva ao Analytics com o recorte do mês.
 */
export default function MonthSummaryPage({ slug, ym }) {
  const { client, loading: clientsLoading } = useClient(slug)
  const { data: events, error, loading, reload } = useAsync(() => fetchClientEvents(slug), [slug])
  const bounds = useMemo(() => (events?.length ? describeEvents(events) : null), [events])

  const data = useMemo(() => {
    if (!bounds || !bounds.months.includes(ym)) return null
    const f = { ...EMPTY_FILTERS, ...monthBounds(ym) }
    const pf = { ...EMPTY_FILTERS, ...monthBounds(shiftMonth(ym, -1)) }
    const list = filterEvents(events, f)
    const summary = summarize(list, f, bounds, 'dia')
    const hasPrev = bounds.months.includes(shiftMonth(ym, -1))
    const prev = hasPrev ? summarize(filterEvents(events, pf), pf, bounds, 'auto', { withSeries: false }) : null
    const top = RELEVANT.flatMap((c) => summary.offenders[c]).sort((a, b) => b.count - a.count).slice(0, 6)
    const r = monthBounds(ym)
    return { f, summary, prev, top, types: typeStats(list, bounds).slice(0, 5), partial: r.from < bounds.min || r.to > bounds.max, prevPartial: hasPrev && monthBounds(shiftMonth(ym, -1)).from < bounds.min }
  }, [events, bounds, ym])

  if (!client && !clientsLoading) return <ErrorState error={new Error(`Cliente "${slug}" não encontrado.`)} />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (loading || !client) return <PageSkeleton label="Carregando o resumo do mês" />
  if (!data) {
    return (
      <EmptyState
        icon={CalendarRange}
        title={`Sem dados de ${client.name} em ${/^\d{4}-\d{2}$/.test(ym) ? fmtMonth(ym) : ym}`}
        action={
          <Link to={`/relatorios/${slug}`} className={btn.primary}>
            Ver os meses disponíveis
          </Link>
        }
      >
        O resumo existe para os meses cobertos pelos logs importados.
      </EmptyState>
    )
  }

  const { f, summary: s, prev, top, types } = data
  const analytics = (extra = {}) => `/analytics/${slug}${qs(filtersToQuery({ ...f, ...extra }))}`
  const before = shiftMonth(ym, -1)
  const after = shiftMonth(ym, 1)
  const exportCtx = { file: `sdai-${slug}-${ym}`, caption: [client.name, `Mês: ${fmtMonth(ym)}${data.partial ? ' (parcial)' : ''}`, `Fonte: histórico do painel TSW · gerado em ${new Date().toLocaleDateString('pt-BR')}`] }
  const maxTop = top[0]?.count || 1

  return (
    <ExportContext.Provider value={exportCtx}>
      <div className="flex flex-col gap-4">
        <PageHeader
          title={`${fmtMonth(ym)} · ${client.name}`}
          logo={<ClientLogo client={client} />}
          subtitle={
            <span className="flex flex-wrap items-center gap-2">
              Resumo do mês: eventos relevantes (operacionais excluídos), comparados com o mês anterior.
              {data.partial && <span className="rounded bg-surface-2 px-1.5 py-px text-[11px] text-ink-2">mês parcial no log</span>}
              {data.prevPartial && <span className="rounded bg-surface-2 px-1.5 py-px text-[11px] text-ink-2">mês anterior parcial: compare com cuidado</span>}
            </span>
          }
          actions={
            <>
              <div className="flex overflow-hidden rounded-lg border border-line">
                <button
                  type="button"
                  disabled={!bounds.months.includes(before)}
                  onClick={() => navigate(`/relatorios/${slug}/mes/${before}`)}
                  aria-label="Mês anterior"
                  className="grid h-9 w-9 place-items-center hover:bg-surface-2 disabled:opacity-35"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={!bounds.months.includes(after)}
                  onClick={() => navigate(`/relatorios/${slug}/mes/${after}`)}
                  aria-label="Próximo mês"
                  className="grid h-9 w-9 place-items-center border-l border-line hover:bg-surface-2 disabled:opacity-35"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
              <Link to={analytics()} className={btn.secondary}>
                Abrir no Analytics <ArrowRight size={14} aria-hidden="true" />
              </Link>
              <Link to={`/relatorios/${slug}/gerar${qs({ de: f.from, ate: f.to })}`} className={btn.primary}>
                <FileText size={15} aria-hidden="true" /> Relatório do mês
              </Link>
            </>
          }
        />

        <KpiRow kpi={s} prev={prev} activeCats={[]} onToggleCat={(cat) => navigate(analytics({ cats: [cat] }))} />

        {s.total === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-10 text-center text-sm text-muted">Nenhum evento relevante neste mês.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <ChartCard
                className="xl:col-span-2"
                title="Eventos por dia"
                subtitle="Clique numa barra (ou arraste) para abrir o trecho no Analytics"
                exportSubtitle={`Eventos relevantes por dia em ${fmtMonth(ym)}, por categoria`}
                legend={<TimelineLegend series={s.series} />}
                chart={<TimelineChart series={s.series} onPickRange={(a, b) => navigate(analytics(filtersForRange(a, b)))} />}
                table={<TimelineTable series={s.series} />}
              />
              <Card title="Pontos que mais apareceram" subtitle="Todas as categorias relevantes" exportable exportSubtitle={`Pontos com mais eventos relevantes em ${fmtMonth(ym)}`}>
                <ol className="mt-3 space-y-2.5 px-5 pb-5">
                  {top.map((r) => {
                    const { Icon, bar } = CAT_UI[r.cat]
                    return (
                      <li key={`${r.cat}|${r.key}`}>
                        <div className="flex items-baseline justify-between gap-2 text-[13px]">
                          <Link to={r.dev ? analytics({ devs: [r.dev] }) : analytics({ search: r.label })} className="min-w-0 truncate hover:underline">
                            <span className="mr-1.5 font-mono text-xs font-semibold">{r.dev || '—'}</span>
                            <span className="text-ink-2">{r.label}</span>
                          </Link>
                          <span className="tnum shrink-0 font-semibold">{fmtInt(r.count)}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="h-1.5 flex-1 rounded-full bg-surface-2">
                            <span className={`block h-full rounded-full ${bar}`} style={{ width: `${(r.count / maxTop) * 100}%` }} />
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted">
                            <Icon size={11} aria-hidden="true" /> {CATEGORIES[r.cat].short}
                          </span>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <ChartCard
                title="Eventos por nó"
                subtitle="Clique em uma barra para abrir o nó no Analytics"
                exportSubtitle={`Eventos relevantes por nó em ${fmtMonth(ym)}`}
                legend={<TimelineLegend series={s.nodes} />}
                chart={<NodeChart nodes={s.nodes} onPickNode={(n) => navigate(analytics({ nodes: [n] }))} />}
                table={<NodeTable nodes={s.nodes} onPickNode={(n) => navigate(analytics({ nodes: [n] }))} />}
              />
              <Card title="Tipos de dispositivo" subtitle="Ocorrências por dispositivo instalado" exportable>
                <ul className="mt-3 divide-y divide-line px-5 pb-4 text-[13px]">
                  {types.map((t) => (
                    <li key={t.code} className="flex items-center justify-between gap-3 py-2">
                      <Link to={analytics({ types: [t.code] })} className="min-w-0 truncate hover:underline">
                        {t.label}
                      </Link>
                      <span className="shrink-0 text-xs text-muted">
                        <span className="tnum font-semibold text-ink">{t.perDevice >= 10 ? fmtInt(Math.round(t.perDevice)) : t.perDevice.toFixed(1).replace('.', ',')}</span> por disp. ·{' '}
                        <span className="tnum">{fmtInt(t.affected)}</span>/<span className="tnum">{fmtInt(t.installed)}</span> com ocorrência
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
      </div>
    </ExportContext.Provider>
  )
}
