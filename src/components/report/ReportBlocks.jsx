import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import ClientLogo from '../ui/ClientLogo.jsx'
import { CAT_UI, STACK_ORDER, activeCats } from '../ui/categoryUi.js'
import { CATEGORIES } from '../../lib/classify.js'
import { delta } from '../../lib/aggregate.js'
import { typeCode } from '../../lib/deviceType.js'
import { DOW_LABELS, fmtDateTime, fmtInt, fmtMonth, fmtNode } from '../../lib/format.js'
import { bucketTick } from '../../lib/timefmt.js'
import logoUrl from '../../assets/brand/ibsystems-logo.svg'

/**
 * Blocos do relatório impresso. Tudo com tamanho fixo em relação à folha A4
 * (largura útil de 186 mm): nada depende da largura da janela, então a impressão
 * sai igual à prévia.
 */

const CONTENT_PX = 703 // 186 mm a 96 dpi

const KPI_CATS = ['fire', 'device', 'supervisory', 'trouble']

export function BlockTitle({ children, hint }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-2 border-b border-line pb-1">
      <h2 className="text-[12px] font-semibold text-ink">{children}</h2>
      {hint && <span className="text-[9.5px] text-muted">{hint}</span>}
    </div>
  )
}

/** Cabeçalho: cliente (logo, nome, painéis, contato), período e quem emitiu. */
export function HeaderBlock({ client, title, period, scope, generatedAt }) {
  const c = client.contact ?? {}
  const contact = [c.name, c.email, c.phone].filter(Boolean).join(' · ')
  return (
    <header className="flex items-stretch justify-between gap-4 border-b-2 border-ink pb-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <ClientLogo client={client} size="lg" />
        <div className="min-w-0">
          <p className="text-[9.5px] font-semibold uppercase tracking-wider text-muted">{title}</p>
          <h1 className="text-[19px] font-bold leading-tight text-ink">{client.name}</h1>
          <p className="text-[10.5px] text-ink-2">{client.sites.map((s) => s.source ?? s.name).join(' · ') || 'Sistema de detecção e alarme de incêndio'}</p>
          {contact && <p className="text-[10px] text-muted">Contato: {contact}</p>}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end justify-between text-right">
        <img src={logoUrl} alt="IBSystems" className="h-6 w-auto" />
        <div>
          <p className="text-[11px] font-semibold text-ink">{period}</p>
          {scope.length > 0 && <p className="max-w-[78mm] text-[9.5px] leading-snug text-muted">{scope.join(' · ')}</p>}
          <p className="text-[9.5px] text-muted">Emitido em {generatedAt}</p>
        </div>
      </div>
    </header>
  )
}

function Trend({ cur, prev }) {
  const d = delta(cur, prev)
  if (prev === null || prev === undefined) return <span className="text-muted">sem período anterior</span>
  if (d === null) return <span className="text-muted">novo no período</span>
  const word = d > 0.5 ? 'aumento' : d < -0.5 ? 'redução' : 'estável'
  return (
    <span>
      <span className="tnum font-semibold text-ink-2">
        {d > 0.5 ? '▲' : d < -0.5 ? '▼' : '='} {Math.abs(Math.round(d))}%
      </span>{' '}
      <span className="text-muted">{word} vs. período anterior</span>
    </span>
  )
}

/** Os 4 indicadores (cartões). */
export function KpiBlock({ kpi, prev }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {KPI_CATS.map((cat) => {
        const { Icon, bar } = CAT_UI[cat]
        const c = kpi.byCat[cat]
        return (
          <div key={cat} className="relative overflow-hidden rounded-md border border-line py-2 pl-3 pr-2">
            <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
            <p className="flex items-center gap-1 text-[9.5px] font-semibold text-ink-2">
              <Icon size={11} aria-hidden="true" /> {CATEGORIES[cat].label}
            </p>
            <p className="tnum text-[22px] font-bold leading-tight">{fmtInt(c.count)}</p>
            <p className="text-[9.5px] text-muted">
              <span className="tnum font-semibold text-ink-2">{fmtInt(c.devices.size)}</span> {cat === 'fire' ? 'em alarme' : cat === 'device' ? 'com falha' : cat === 'supervisory' ? 'pontos' : 'pontos / nós'}
            </p>
            <p className="text-[9px]">
              <Trend cur={c.count} prev={prev ? prev.byCat[cat].count : null} />
            </p>
          </div>
        )
      })}
    </div>
  )
}

function CatLegend({ cats }) {
  return (
    <ul className="flex flex-wrap gap-x-3 text-[9.5px] text-ink-2">
      {cats.map((c) => (
        <li key={c} className="flex items-center gap-1">
          <span className="inline-block size-2 rounded-[2px]" style={{ background: CAT_UI[c].css }} />
          {CATEGORIES[c].label}
        </li>
      ))}
    </ul>
  )
}

const axis = { fontSize: 9, fill: '#667085' }

/** Linha do tempo com largura fixa da folha: barras empilhadas por categoria. */
export function TimelineBlock({ series, title = 'Eventos ao longo do tempo' }) {
  const cats = activeCats(series)
  const span = series.length ? series.at(-1).key + series.gran.size - series[0].key : 0
  return (
    <div>
      <BlockTitle hint={`por ${series.gran.label.toLowerCase()}`}>{title}</BlockTitle>
      <CatLegend cats={cats} />
      <BarChart width={CONTENT_PX} height={170} data={series} margin={{ top: 6, right: 4, bottom: 0, left: -18 }} barCategoryGap="12%">
        <CartesianGrid vertical={false} stroke="#e3e6eb" />
        <XAxis dataKey="key" tickFormatter={(k) => bucketTick(k, series.gran, span)} tick={axis} tickLine={false} axisLine={{ stroke: '#e3e6eb' }} minTickGap={28} />
        <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
        {STACK_ORDER.filter((c) => cats.includes(c)).map((c) => (
          <Bar key={c} dataKey={c} stackId="s" fill={CAT_UI[c].css} isAnimationActive={false} />
        ))}
      </BarChart>
    </div>
  )
}

/** Eventos por nó: barras horizontais empilhadas (HTML, nítido na impressão). */
export function NodesBlock({ nodes, max = 10 }) {
  const shown = nodes.slice(0, max)
  const rest = nodes.slice(max)
  const top = Math.max(1, ...shown.map((n) => n.total))
  const cats = STACK_ORDER.filter((c) => c !== 'info' && nodes.some((n) => n[c] > 0))
  return (
    <div>
      <BlockTitle hint={rest.length ? `${nodes.length} nós · ${max} maiores` : `${nodes.length} nós`}>Eventos por nó</BlockTitle>
      <CatLegend cats={cats} />
      <ul className="mt-1.5 space-y-1">
        {shown.map((n) => (
          <li key={n.node} className="grid grid-cols-[46px_1fr_40px] items-center gap-1.5 text-[10px]">
            <span className="text-ink-2">{fmtNode(n.node)}</span>
            <span className="flex h-2.5 overflow-hidden rounded-[2px] bg-surface-2">
              {cats.map((c) => n[c] > 0 && <span key={c} style={{ width: `${(n[c] / top) * 100}%`, background: CAT_UI[c].css }} />)}
            </span>
            <span className="tnum text-right font-semibold">{fmtInt(n.total)}</span>
          </li>
        ))}
        {rest.length > 0 && <li className="text-[9.5px] text-muted">+ {rest.length} nós com {fmtInt(rest.reduce((a, n) => a + n.total, 0))} eventos</li>}
      </ul>
    </div>
  )
}

const ORDER = [1, 2, 3, 4, 5, 6, 0]

/** Quando os eventos acontecem: dia da semana × hora, compacto. */
export function HeatBlock({ heat, max }) {
  return (
    <div>
      <BlockTitle hint="horário do painel">Quando os eventos acontecem</BlockTitle>
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: '24px repeat(24, minmax(0, 1fr))' }}>
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="tnum text-center text-[8px] text-muted">
            {h % 3 === 0 ? String(h).padStart(2, '0') : ''}
          </span>
        ))}
        {ORDER.map((d) => (
          <div key={d} className="contents">
            <span className="text-[9px] leading-[11px] text-ink-2">{DOW_LABELS[d]}</span>
            {heat[d].map((v, h) => (
              <span
                key={h}
                className="h-[11px] rounded-[2px]"
                style={{ background: v ? `color-mix(in oklab, var(--c-trouble) ${12 + Math.sqrt(v / max) * 88}%, #fff)` : '#f3f4f6' }}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="mt-1 text-[9px] text-muted">Cor mais forte = mais eventos naquela hora do dia da semana.</p>
    </div>
  )
}

/** Top N de reincidência de uma categoria. */
export function TopBlock({ cat, rows, n = 10 }) {
  const shown = rows.slice(0, n)
  const max = shown[0]?.count || 1
  const { Icon, bar } = CAT_UI[cat]
  return (
    <div>
      <BlockTitle hint={`${Math.min(n, rows.length)} de ${fmtInt(rows.length)} pontos`}>
        <span className="inline-flex items-center gap-1">
          <Icon size={12} aria-hidden="true" /> Reincidência · {CATEGORIES[cat].label}
        </span>
      </BlockTitle>
      {shown.length === 0 ? (
        <p className="py-2 text-[10px] text-muted">Nenhum registro no período.</p>
      ) : (
        <table className="w-full table-fixed text-[9.5px]">
          <thead className="text-muted">
            <tr>
              <th className="w-4 pb-0.5 text-left font-medium">#</th>
              <th className="w-[62px] pb-0.5 text-left font-medium">Ponto</th>
              <th className="pb-0.5 text-left font-medium">Descrição</th>
              <th className="w-[54px] pb-0.5 text-right font-medium">Ocorr.</th>
              <th className="w-[52px] pb-0.5 text-right font-medium">Última</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.key} className="border-t border-line/70">
                <td className="tnum py-[2px] text-muted">{i + 1}</td>
                <td className="truncate py-[2px] font-mono text-[9px] font-semibold">{r.dev || '—'}</td>
                <td className="truncate py-[2px] pr-1" title={r.label}>
                  {r.label}
                  {r.type && <span className="ml-1 text-muted">({typeCode(r.type)})</span>}
                </td>
                <td className="py-[2px]">
                  <span className="flex items-center justify-end gap-1">
                    <span className="h-1.5 w-5 overflow-hidden rounded-full bg-surface-2">
                      <span className={`block h-full ${bar}`} style={{ width: `${(r.count / max) * 100}%` }} />
                    </span>
                    <span className="tnum font-semibold">{fmtInt(r.count)}</span>
                  </span>
                </td>
                <td className="tnum py-[2px] text-right text-ink-2">{fmtDateTime(r.last).slice(0, 5)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

const fmtRate = (n) => (n >= 10 ? fmtInt(Math.round(n)) : n.toFixed(1).replace('.', ','))

/** Comparação entre tipos de dispositivo. */
export function TypesBlock({ rows, max = 10 }) {
  const shown = rows.slice(0, max)
  const top = Math.max(...shown.map((r) => r.perDevice), 1)
  return (
    <div>
      <BlockTitle hint="ocorrências relevantes por dispositivo instalado">Tipos de dispositivo mais problemáticos</BlockTitle>
      <table className="w-full text-[9.5px]">
        <thead className="text-muted">
          <tr>
            <th className="pb-0.5 text-left font-medium">Tipo</th>
            <th className="pb-0.5 text-right font-medium">Instalados</th>
            <th className="pb-0.5 text-right font-medium">Com ocorrência</th>
            <th className="w-[45%] pb-0.5 pl-3 text-left font-medium">Ocorrências por dispositivo</th>
            <th className="pb-0.5 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.code} className="border-t border-line/70">
              <td className="py-[2px]">{r.label}</td>
              <td className="tnum py-[2px] text-right">{fmtInt(r.installed)}</td>
              <td className="tnum py-[2px] text-right">
                {fmtInt(r.affected)} <span className="text-muted">({Math.round(r.share * 100)}%)</span>
              </td>
              <td className="py-[2px] pl-3">
                <span className="flex items-center gap-1.5">
                  <span className="tnum w-7 text-right font-semibold">{fmtRate(r.perDevice)}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <span className="block h-full bg-ink-2" style={{ width: `${(r.perDevice / top) * 100}%` }} />
                  </span>
                </span>
              </td>
              <td className="tnum py-[2px] text-right">{fmtInt(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Resumo mês a mês (mais antigo primeiro, como se lê num relatório). */
export function MonthlyBlock({ rows }) {
  const ordered = [...rows].reverse()
  return (
    <div>
      <BlockTitle hint="eventos relevantes por mês · parcial = mês incompleto no log">Resumo mensal</BlockTitle>
      <table className="w-full text-[9.5px]">
        <thead className="text-muted">
          <tr>
            <th className="pb-0.5 text-left font-medium">Mês</th>
            {KPI_CATS.map((c) => (
              <th key={c} className="pb-0.5 text-right font-medium">
                {CATEGORIES[c].short}
              </th>
            ))}
            <th className="pb-0.5 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((r) => (
            <tr key={r.ym} className="border-t border-line/70">
              <td className="py-[2px]">
                {fmtMonth(r.ym)}
                {r.partial && <span className="ml-1 text-muted">(parcial)</span>}
              </td>
              {KPI_CATS.map((c) => (
                <td key={c} className="tnum py-[2px] text-right">
                  {fmtInt(r.counts[c])}
                </td>
              ))}
              <td className="tnum py-[2px] text-right font-semibold">{fmtInt(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Observações livres de quem emite o relatório. */
export function NotesBlock({ text }) {
  return (
    <div>
      <BlockTitle>Observações</BlockTitle>
      <p className="whitespace-pre-wrap text-[10.5px] leading-relaxed text-ink">{text}</p>
    </div>
  )
}
