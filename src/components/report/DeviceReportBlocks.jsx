import { Activity, CalendarDays, Repeat, Timer, Zap } from 'lucide-react'
import ClientLogo from '../ui/ClientLogo.jsx'
import { BlockTitle } from './ReportBlocks.jsx'
import { isIntermittent } from '../../lib/device.js'
import { deviceType } from '../../lib/deviceType.js'
import { fmtDateTime, fmtInt, fmtNode } from '../../lib/format.js'
import { ddmmyyyy, fmtDuration, hhmm } from '../../lib/timefmt.js'
import logoUrl from '../../assets/brand/ibsystems-logo.svg'

/** Blocos do relatório individual de um dispositivo (folha A4, largura útil 186 mm). */

const DAY = 86400000
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const NO_LOG = 'color-mix(in oklab, var(--muted) 38%, #fff)'
const CONTENT_PX = 703

/** Cabeçalho: cliente, dispositivo (endereço, descrição, tipo) e período. */
export function DeviceHeaderBlock({ client, p, period, generatedAt }) {
  const t = deviceType(p.type)
  return (
    <header className="border-b-2 border-ink pb-2.5">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <ClientLogo client={client} size="md" />
          <div className="min-w-0">
            <p className="text-[9.5px] font-semibold uppercase tracking-wider text-muted">Relatório do dispositivo · {client.name}</p>
            <h1 className="flex flex-wrap items-baseline gap-x-2 text-ink">
              <span className="font-mono text-[19px] font-bold">{p.dev}</span>
              <span className="text-[13px] font-medium text-ink-2">{p.label}</span>
            </h1>
          </div>
        </div>
        <img src={logoUrl} alt="IBSystems" className="h-6 w-auto shrink-0" />
      </div>
      <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-[10px] text-ink-2">
        <span>
          {p.type ? `${t.code} · ${t.label}` : 'Tipo não informado'}
          {p.address && ` · ${fmtNode(p.address.node)} · laço ${p.address.loop} · endereço ${p.address.device}`}
        </span>
        <span>
          <strong className="font-semibold text-ink">{period}</strong> · emitido em {generatedAt}
        </span>
      </div>
    </header>
  )
}

function Stat({ icon: Icon, label, value, hint }) {
  return (
    <div className="rounded-md border border-line px-2.5 py-1.5">
      <p className="flex items-center gap-1 text-[9.5px] font-medium text-muted">
        <Icon size={10} aria-hidden="true" /> {label}
      </p>
      <p className="tnum text-[17px] font-bold leading-tight">{value}</p>
      {hint && <p className="truncate text-[9px] text-muted">{hint}</p>}
    </div>
  )
}

/** Resumo: ocorrências, dias, maior rajada, intervalo típico e diagnóstico. */
export function DeviceSummaryBlock({ p }) {
  const states = Object.entries(p.states).sort((a, b) => b[1] - a[1])
  const intermittent = isIntermittent(p)
  return (
    <div>
      <div className="grid grid-cols-4 gap-2">
        <Stat icon={Activity} label="Ocorrências no período" value={fmtInt(p.count)} hint={states.slice(0, 2).map(([s, n]) => `${s} ${fmtInt(n)}`).join(' · ')} />
        <Stat icon={CalendarDays} label="Dias com ocorrência" value={fmtInt(p.days)} hint={`${fmtInt(p.history.days)} dias em todo o histórico`} />
        <Stat icon={Zap} label="Maior rajada em 1 hora" value={fmtInt(p.burst1h.count)} hint={p.burst1h.start ? `${ddmmyyyy(p.burst1h.start)} a partir de ${hhmm(p.burst1h.start)}` : '—'} />
        <Stat icon={Timer} label="Intervalo típico" value={fmtDuration(p.medianGap)} hint="mediana entre ocorrências seguidas" />
      </div>
      <p className={`mt-2 flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-[10px] ${intermittent ? 'tint-device' : 'bg-surface-2 text-ink-2'}`}>
        <Repeat size={11} className="mt-px shrink-0" aria-hidden="true" />
        {intermittent
          ? 'Comportamento intermitente: mais da metade das ocorrências vem a menos de 5 minutos da anterior (indício de mau contato, base, umidade ou fiação).'
          : 'Sem comportamento intermitente no período: as ocorrências são espaçadas.'}
        {p.history.first && ` No histórico: ${fmtInt(p.history.total)} ocorrências de ${ddmmyyyy(p.history.first)} a ${ddmmyyyy(p.history.last)}.`}
      </p>
    </div>
  )
}

/** Calendário de todo o histórico, dimensionado para a largura da folha. */
export function DeviceCalendarBlock({ p, covered }) {
  if (!p.history.first) return null
  const first = p.history.first - (p.history.first % DAY)
  const end = p.history.last - (p.history.last % DAY)
  const start = first - ((new Date(first).getUTCDay() + 6) % 7) * DAY
  const weeks = []
  let max = 1
  for (let w = start; w <= end; w += 7 * DAY) {
    const col = []
    for (let d = 0; d < 7; d++) {
      const ts = w + d * DAY
      const day = new Date(ts).toISOString().slice(0, 10)
      const inside = ts >= first && ts <= end
      const n = inside ? p.history.perDay.get(day) ?? 0 : null
      if (n > max) max = n
      col.push({ ts, n, noLog: inside && !n && !covered.has(day) })
    }
    weeks.push(col)
  }
  const cell = Math.max(5, Math.min(12, Math.floor((CONTENT_PX - 30) / weeks.length) - 2))
  const color = (c) => (c.noLog ? NO_LOG : c.n ? `color-mix(in oklab, var(--c-trouble) ${12 + Math.sqrt(c.n / max) * 88}%, #fff)` : '#f3f4f6')
  return (
    <div>
      <BlockTitle hint="cada quadrado é um dia · colunas são semanas">Histórico completo</BlockTitle>
      <div className="flex gap-[2px]">
        <div className="flex flex-col gap-[2px] pr-1 pt-[12px] text-[8px] text-muted" style={{ width: 24 }}>
          {['Seg', '', 'Qua', '', 'Sex', '', ''].map((l, i) => (
            <span key={i} style={{ height: cell, lineHeight: `${cell}px` }}>
              {l}
            </span>
          ))}
        </div>
        {weeks.map((col, i) => {
          const firstDay = col.find((c) => c.n !== null)
          const month = firstDay && (new Date(firstDay.ts).getUTCDate() <= 7 || i === 0) ? MONTHS[new Date(firstDay.ts).getUTCMonth()] : ''
          return (
            <div key={i} className="flex flex-col gap-[2px]">
              <span className="h-[10px] whitespace-nowrap text-[8px] leading-[10px] text-muted">{month}</span>
              {col.map((c) => (
                <span key={c.ts} className="rounded-[2px]" style={{ width: cell, height: cell, background: c.n === null ? 'transparent' : color(c) }} />
              ))}
            </div>
          )
        })}
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[9px] text-muted">
        menos
        {[0, 0.15, 0.4, 0.7, 1].map((v) => (
          <span key={v} className="inline-block size-2 rounded-[2px]" style={{ background: v ? `color-mix(in oklab, var(--c-trouble) ${12 + Math.sqrt(v) * 88}%, #fff)` : '#f3f4f6' }} />
        ))}
        mais · pico de {fmtInt(max)} em um dia
        <span className="ml-2 inline-block size-2 rounded-[2px]" style={{ background: NO_LOG }} /> sem log do painel
      </p>
    </div>
  )
}

/** Estados registrados no período. */
export function DeviceStatesBlock({ p }) {
  const rows = Object.entries(p.states).sort((a, b) => b[1] - a[1])
  const max = rows[0]?.[1] || 1
  return (
    <div>
      <BlockTitle>Estados registrados</BlockTitle>
      <ul className="space-y-1">
        {rows.slice(0, 8).map(([s, n]) => (
          <li key={s} className="grid grid-cols-[1fr_90px_40px] items-center gap-2 text-[10px]">
            <span className="truncate font-medium">{s}</span>
            <span className="h-2 overflow-hidden rounded-full bg-surface-2">
              <span className="block h-full bg-device" style={{ width: `${(n / max) * 100}%` }} />
            </span>
            <span className="tnum text-right font-semibold">{fmtInt(n)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Tempo entre ocorrências seguidas. */
export function DeviceIntervalsBlock({ p }) {
  const max = Math.max(1, ...p.intervals.map((b) => b.count))
  return (
    <div>
      <BlockTitle hint="muitos intervalos curtos = intermitente">Tempo entre ocorrências seguidas</BlockTitle>
      <ul className="space-y-[3px]">
        {p.intervals.map((b) => (
          <li key={b.label} className="grid grid-cols-[56px_1fr_40px] items-center gap-2 text-[10px]">
            <span className="text-ink-2">{b.label}</span>
            <span className="h-2 overflow-hidden rounded-sm bg-surface-2">
              <span className="block h-full bg-device" style={{ width: `${(b.count / max) * 100}%` }} />
            </span>
            <span className="tnum text-right font-semibold">{fmtInt(b.count)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Quem falha junto (mesmo nó, até 2 min). */
export function DeviceNeighborsBlock({ p }) {
  return (
    <div>
      <BlockTitle hint="mesmo nó, até 2 min de diferença">Falham junto</BlockTitle>
      {p.neighbors.length === 0 ? (
        <p className="py-1 text-[10px] text-muted">Nenhum outro dispositivo falhou junto no período.</p>
      ) : (
        <table className="w-full table-fixed text-[9.5px]">
          <tbody>
            {p.neighbors.slice(0, 6).map((n) => (
              <tr key={n.dev} className="border-t border-line/70 first:border-t-0">
                <td className="w-[62px] py-[2px] font-mono text-[9px] font-semibold">{n.dev}</td>
                <td className="truncate py-[2px] pr-1 text-ink-2">{n.label}</td>
                <td className="tnum w-[70px] py-[2px] text-right">
                  {fmtInt(n.together)}× <span className="text-muted">({Math.round(n.share * 100)}%)</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/** Últimas ocorrências do período. */
export function DeviceLastBlock({ events, n = 8 }) {
  const rows = [...events].sort((a, b) => b.ts - a.ts).slice(0, n)
  return (
    <div>
      <BlockTitle hint={`${Math.min(n, events.length)} de ${fmtInt(events.length)}`}>Últimas ocorrências</BlockTitle>
      <table className="w-full text-[9.5px]">
        <tbody>
          {rows.map((e) => (
            <tr key={e.id} className="border-t border-line/70 first:border-t-0">
              <td className="tnum w-[92px] py-[2px] text-ink-2">{fmtDateTime(e.ts)}</td>
              <td className="py-[2px] font-medium">{e.state || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
