import { useMemo, useState } from 'react'
import { Card } from './ui/Card.jsx'
import { CAT_UI, STACK_ORDER } from './ui/categoryUi.js'
import { CATEGORIES } from '../lib/classify.js'
import { isKnownType, typeStats } from '../lib/deviceType.js'
import { fmtInt } from '../lib/format.js'

const fmtRate = (n) => (n >= 10 ? fmtInt(Math.round(n)) : n.toFixed(1).replace('.', ','))
const PAGE = 8

/**
 * Comparação entre tipos de dispositivo (DF, AM, DT…): ocorrências por
 * dispositivo instalado, para achar o tipo mais problemático sem ser enganado
 * pelo tipo mais numeroso. Clique numa linha para filtrar o tipo.
 */
export default function TypesPanel({ list, bounds, activeTypes, onPickType }) {
  const rows = useMemo(() => typeStats(list, bounds), [list, bounds])
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  const max = Math.max(...rows.map((r) => r.perDevice))
  const shown = all ? rows : rows.slice(0, PAGE)

  return (
    <Card
      title="Tipos de dispositivo mais problemáticos"
      subtitle="Ocorrências relevantes por dispositivo instalado de cada tipo · clique para filtrar o tipo"
      exportSubtitle="Ocorrências relevantes por dispositivo instalado de cada tipo"
      exportable
    >
      <div className="mt-3 overflow-x-auto border-t border-line">
        <table className="w-full min-w-[720px] text-left text-[13px]">
          <thead className="text-xs text-muted">
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pl-5 pr-3 font-medium">Tipo</th>
              <th scope="col" className="py-2 pr-3 text-right font-medium" title="Dispositivos deste tipo em todo o histórico">Instalados</th>
              <th scope="col" className="py-2 pr-3 text-right font-medium" title="Dispositivos com pelo menos uma ocorrência no recorte">Com ocorrência</th>
              <th scope="col" className="w-64 py-2 pr-3 font-medium">Ocorrências por dispositivo</th>
              <th scope="col" className="py-2 pr-5 font-medium">Composição</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((r) => {
              const on = activeTypes.includes(r.code)
              return (
                <tr key={r.code} className={`cursor-pointer hover:bg-surface-2 ${on ? 'bg-accent/5' : ''}`} onClick={() => onPickType(r.code)}>
                  <th scope="row" className="py-2 pl-5 pr-3 font-normal">
                    <button type="button" className="text-left" aria-pressed={on} title={on ? 'Remover o filtro deste tipo' : 'Filtrar só este tipo'}>
                      {isKnownType(r.code) ? (
                        <>
                          <span className="mr-2 inline-grid min-w-8 place-items-center rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-xs font-bold">{r.code}</span>
                          <span className="font-medium">{r.label.replace(/^\S+ · /, '')}</span>
                        </>
                      ) : (
                        <span className="font-medium text-ink-2" title="Tipo informado pelo TSW, sem sigla cadastrada">
                          {r.label}
                        </span>
                      )}
                    </button>
                  </th>
                  <td className="tnum py-2 pr-3 text-right text-ink-2">{fmtInt(r.installed)}</td>
                  <td className="tnum py-2 pr-3 text-right">
                    {fmtInt(r.affected)} <span className="text-xs text-muted">({Math.round(r.share * 100)}%)</span>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="tnum w-12 text-right font-semibold">{fmtRate(r.perDevice)}</span>
                      <span className="h-2 flex-1 rounded-full bg-surface-2" aria-hidden="true">
                        <span className="block h-full rounded-full bg-ink-2" style={{ width: `${Math.max(3, (r.perDevice / max) * 100)}%` }} />
                      </span>
                    </div>
                  </td>
                  <td className="py-2 pr-5">
                    <div className="flex h-2 w-36 overflow-hidden rounded-full bg-surface-2" title={STACK_ORDER.filter((c) => r[c]).map((c) => `${CATEGORIES[c].short}: ${fmtInt(r[c])}`).join(' · ')}>
                      {STACK_ORDER.map((c) => r[c] > 0 && <span key={c} className={CAT_UI[c].bar} style={{ width: `${(r[c] / r.total) * 100}%` }} />)}
                    </div>
                    <span className="tnum text-[11px] text-muted">{fmtInt(r.total)} ocorrências</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rows.length > PAGE && (
        <div className="no-print flex justify-center border-t border-line py-2.5">
          <button type="button" onClick={() => setAll((a) => !a)} className="h-8 rounded-md px-3 text-[13px] font-medium text-accent hover:bg-accent/10">
            {all ? 'Mostrar menos' : `Mostrar todos (${rows.length})`}
          </button>
        </div>
      )}
    </Card>
  )
}
