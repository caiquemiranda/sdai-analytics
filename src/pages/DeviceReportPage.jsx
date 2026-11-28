import { useMemo, useState } from 'react'
import { ArrowLeft, Cpu, Printer } from 'lucide-react'
import ReportPaper from '../components/report/ReportPaper.jsx'
import { NotesBlock, TimelineBlock } from '../components/report/ReportBlocks.jsx'
import {
  DeviceCalendarBlock,
  DeviceHeaderBlock,
  DeviceIntervalsBlock,
  DeviceLastBlock,
  DeviceNeighborsBlock,
  DeviceStatesBlock,
  DeviceSummaryBlock,
} from '../components/report/DeviceReportBlocks.jsx'
import Link from '../components/ui/Link.jsx'
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from '../components/ui/states.jsx'
import { btn } from '../components/ui/styles.js'
import { useClient } from '../hooks/clients.js'
import { useAsync } from '../hooks/useAsync.js'
import { REPORT_PAGE_CSS, useReportMode } from '../hooks/useReportMode.js'
import { fetchClientEvents } from '../lib/api.js'
import { EMPTY_FILTERS, buildSeries, describeEvents, filterEvents } from '../lib/aggregate.js'
import { deviceProfile } from '../lib/device.js'
import { filtersFromQuery, filtersToQuery } from '../lib/filterParams.js'
import { periodText } from '../lib/filterText.js'
import { fmtMonth } from '../lib/format.js'
import { monthBounds } from '../lib/monthly.js'
import { navigate, qs, useLocation } from '../lib/router.js'

/** Blocos do relatório do dispositivo, na ordem em que aparecem. */
const DEVICE_BLOCKS = [
  { id: 'cab', label: 'Cabeçalho (cliente, dispositivo, período)', span: 'full', on: true },
  { id: 'resumo', label: 'Resumo e diagnóstico', span: 'full', on: true },
  { id: 'calendario', label: 'Histórico completo (calendário)', span: 'full', on: true },
  { id: 'tempo', label: 'Ocorrências ao longo do tempo', span: 'full', on: true },
  { id: 'estados', label: 'Estados registrados', span: 'half', on: true },
  { id: 'intervalos', label: 'Tempo entre ocorrências', span: 'half', on: true },
  { id: 'juntos', label: 'Falham junto', span: 'half', on: true },
  { id: 'ultimos', label: 'Últimas ocorrências', span: 'half', on: true },
  { id: 'obs', label: 'Observações (texto livre)', span: 'full', on: false },
]
const DEFAULT_BLOCKS = DEVICE_BLOCKS.filter((b) => b.on).map((b) => b.id)

const readNotes = (key) => {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

/** Relatório impresso de um dispositivo (?dev=4:M1-12-0&de=&ate=&blocos=). */
export default function DeviceReportPage({ slug }) {
  useReportMode()
  const { client, loading: clientsLoading } = useClient(slug)
  const { path, query } = useLocation()
  const { data: events, error, loading, reload } = useAsync(() => fetchClientEvents(slug), [slug])
  const queryKey = query.toString()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filters = useMemo(() => filtersFromQuery(query), [queryKey])
  const dev = filters.devs[0] ?? ''
  const blocks = useMemo(() => {
    const raw = query.get('blocos')
    return raw === null ? DEFAULT_BLOCKS : raw.split(',').filter((id) => DEVICE_BLOCKS.some((b) => b.id === id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey])
  const notesKey = `sdai-relatorio-obs:${slug}:${dev}`
  const [notes, setNotes] = useState(() => readNotes(notesKey))

  const setQuery = (patch, nextBlocks = blocks) =>
    navigate(
      path + qs({ ...filtersToQuery({ ...EMPTY_FILTERS, devs: [dev], from: filters.from, to: filters.to, ...patch }), blocos: nextBlocks.join(',') === DEFAULT_BLOCKS.join(',') ? '' : nextBlocks.join(',') || 'nenhum' }),
      { replace: true, scroll: false },
    )
  const toggleBlock = (id) => setQuery({}, blocks.includes(id) ? blocks.filter((b) => b !== id) : DEVICE_BLOCKS.map((b) => b.id).filter((b) => b === id || blocks.includes(b)))
  const saveNotes = (t) => {
    setNotes(t)
    try {
      localStorage.setItem(notesKey, t)
    } catch {
      /* só nesta sessão */
    }
  }

  const bounds = useMemo(() => (events?.length ? describeEvents(events) : null), [events])
  const data = useMemo(() => {
    if (!bounds || !dev) return null
    // ocorrências relevantes do dispositivo no período (o resto dos filtros não se aplica aqui)
    const f = { ...EMPTY_FILTERS, devs: [dev], from: filters.from, to: filters.to }
    const inRange = filterEvents(events, f)
    return {
      inRange,
      profile: deviceProfile(events, inRange, dev),
      series: buildSeries(inRange, f),
      covered: new Set(events.map((e) => e.day)),
    }
  }, [events, bounds, dev, filters.from, filters.to])

  if (!client && !clientsLoading) return <ErrorState error={new Error(`Cliente "${slug}" não encontrado.`)} />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (loading || !client) return <PageSkeleton label="Montando o relatório do dispositivo" />
  if (!dev || !bounds?.devices.some((d) => d.dev === dev)) {
    return (
      <EmptyState
        icon={Cpu}
        title="Escolha um dispositivo"
        action={
          <Link to={`/analytics/${slug}`} className={btn.primary}>
            Ir para o Analytics
          </Link>
        }
      >
        Abra a análise de um dispositivo no Analytics (filtro <strong>Dispositivo</strong>) e use <strong>Relatório do dispositivo</strong>.
      </EmptyState>
    )
  }

  const p = data.profile
  const period = `Período: ${periodText(filters, bounds)}`
  const nodes = {
    cab: <DeviceHeaderBlock client={client} p={p} period={period} generatedAt={new Date().toLocaleDateString('pt-BR')} />,
    resumo: <DeviceSummaryBlock p={p} />,
    calendario: <DeviceCalendarBlock p={p} covered={data.covered} />,
    tempo: data.inRange.length ? <TimelineBlock series={data.series} title="Ocorrências ao longo do tempo" /> : null,
    estados: data.inRange.length ? <DeviceStatesBlock p={p} /> : null,
    intervalos: data.inRange.length > 1 ? <DeviceIntervalsBlock p={p} /> : null,
    juntos: <DeviceNeighborsBlock p={p} />,
    ultimos: data.inRange.length ? <DeviceLastBlock events={data.inRange} /> : null,
    obs: notes.trim() ? <NotesBlock text={notes.trim()} /> : null,
  }
  const sections = DEVICE_BLOCKS.filter((b) => blocks.includes(b.id) && nodes[b.id]).map((b) => ({ id: b.id, span: b.span, node: nodes[b.id] }))
  const monthValue = bounds.months.find((ym) => {
    const r = monthBounds(ym)
    return r.from === filters.from && r.to === filters.to
  })

  return (
    <div className="flex flex-col gap-4">
      <style>{REPORT_PAGE_CSS}</style>
      <div className="no-print flex flex-col gap-4">
        <PageHeader
          title={`Relatório do dispositivo · ${dev}`}
          subtitle={`${p.label} · ${client.name}. A prévia abaixo é exatamente o que será impresso (A4).`}
          actions={
            <>
              <Link to={`/analytics/${slug}${qs(filtersToQuery({ ...EMPTY_FILTERS, devs: [dev], from: filters.from, to: filters.to }))}`} className={btn.secondary}>
                <ArrowLeft size={15} aria-hidden="true" /> Voltar à análise
              </Link>
              <button type="button" onClick={() => window.print()} className={btn.primary}>
                <Printer size={15} aria-hidden="true" /> Imprimir / PDF
              </button>
            </>
          }
        />

        <section className="grid grid-cols-1 gap-4 rounded-xl border border-line bg-surface p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
            Período
            <select
              value={monthValue ?? (filters.from || filters.to ? 'custom' : '')}
              onChange={(e) => e.target.value !== 'custom' && setQuery(e.target.value ? monthBounds(e.target.value) : { from: '', to: '' })}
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
            <span className="font-normal text-muted">O calendário mostra sempre todo o histórico do dispositivo.</span>
          </label>

          <fieldset>
            <legend className="mb-2 text-xs font-medium text-ink-2">O que entra no relatório</legend>
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {DEVICE_BLOCKS.map((b) => (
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
                placeholder="Constatações da vistoria, ação recomendada…"
                aria-label="Observações do relatório"
                className="mt-2 w-full rounded-lg border border-line bg-surface p-2.5 text-[13px] outline-none focus:border-accent"
              />
            )}
          </fieldset>
        </section>
      </div>

      {sections.length ? (
        <ReportPaper sections={sections} measureKey={[queryKey, notes, client.logoVersion, events.length].join('|')} />
      ) : (
        <p className="no-print rounded-xl border border-dashed border-line p-10 text-center text-sm text-muted">Escolha pelo menos um bloco para o relatório.</p>
      )}
    </div>
  )
}
