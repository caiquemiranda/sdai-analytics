/**
 * Tipos de dispositivo: o TSW informa o tipo em inglês na linha "<TIPO>  <ESTADO>"
 * (SMOKE DETECTOR, PULL STATION…). Aqui ele vira a sigla usada em campo
 * (DF, AM, DT…), para filtrar e comparar quais tipos de dispositivo dão mais problema.
 *
 * Tipos desconhecidos continuam aparecendo, com o nome original do TSW.
 */
export const TYPE_MAP = {
  'SMOKE DETECTOR': { code: 'DF', label: 'Detector de fumaça' },
  'PULL STATION': { code: 'AM', label: 'Acionador manual' },
  'HEAT DETECTOR': { code: 'DT', label: 'Detector térmico' },
  'FIRE MONITOR ZONE': { code: 'MZ', label: 'Módulo de zona (incêndio)' },
  'SUPERVISORY MONITOR': { code: 'MS', label: 'Módulo de supervisão' },
  'SPRINKLER MONITOR': { code: 'SP', label: 'Supervisão de sprinkler' },
  'TROUBLE MONITOR': { code: 'MF', label: 'Monitor de falha' },
  'SIGNAL CIRCUIT': { code: 'CS', label: 'Circuito de sinalização' },
  'QUICK ALERT SIGNAL': { code: 'AV', label: 'Avisador audiovisual' },
  VISUAL: { code: 'AV', label: 'Avisador audiovisual' },
  'AUXILIARY RELAY': { code: 'RA', label: 'Relé auxiliar' },
  'ALARM RELAY': { code: 'RL', label: 'Relé de alarme' },
  'TROUBLE RELAY': { code: 'RF', label: 'Relé de falha' },
  'CONTROL CIRCUIT': { code: 'CC', label: 'Circuito de controle' },
  'UTILITY POINT': { code: 'PU', label: 'Ponto utilitário' },
  'MAPNET ISOLATOR': { code: 'IS', label: 'Isolador de laço' },
  'AUX POWER': { code: 'FA', label: 'Fonte auxiliar' },
}

const NONE = { code: '—', label: 'Sem tipo informado' }

/** { code, label, tsw } do tipo informado pelo TSW. */
export function deviceType(tsw) {
  const key = (tsw ?? '').trim().toUpperCase()
  if (!key) return { ...NONE, tsw: '' }
  const t = TYPE_MAP[key]
  return t ? { ...t, tsw: key } : { code: key, label: key, tsw: key }
}

export const typeCode = (tsw) => deviceType(tsw).code

const KNOWN = new Set(Object.values(TYPE_MAP).map((t) => t.code))
/** A sigla é uma das conhecidas (DF, AM…)? Tipos novos do TSW aparecem pelo nome. */
export const isKnownType = (code) => KNOWN.has(code)

/** Rótulo curto para listas: "DF · Detector de fumaça". */
export const typeLabel = (code) => {
  const t = Object.values(TYPE_MAP).find((x) => x.code === code)
  return t ? `${code} · ${t.label}` : code === NONE.code ? NONE.label : code
}

/**
 * Comparação entre tipos de dispositivo no recorte: quantos dispositivos de cada
 * tipo existem no histórico, quantos tiveram ocorrência e quantas ocorrências por
 * dispositivo. Normalizar por dispositivo evita que o tipo mais numeroso pareça o pior.
 * @param {object[]} list eventos do recorte (já filtrados)
 * @param {{ devices: { dev: string, type: string }[] }} bounds metadados de todo o histórico
 */
export function typeStats(list, bounds) {
  const byCode = new Map()
  const row = (code) => {
    let r = byCode.get(code)
    if (!r) byCode.set(code, (r = { code, label: typeLabel(code), installed: 0, affected: new Set(), fire: 0, device: 0, supervisory: 0, trouble: 0, total: 0 }))
    return r
  }
  for (const d of bounds.devices) row(typeCode(d.type)).installed++
  const devType = new Map(bounds.devices.map((d) => [d.dev, typeCode(d.type)]))
  for (const e of list) {
    if (!e.dev || e.cat === 'info') continue
    const r = row(devType.get(e.dev) ?? typeCode(e.type))
    r[e.cat]++
    r.total++
    r.affected.add(e.dev)
  }
  return [...byCode.values()]
    .filter((r) => r.total > 0)
    .map((r) => ({ ...r, affected: r.affected.size, perDevice: r.installed ? r.total / r.installed : r.total, share: r.installed ? r.affected.size / r.installed : 1 }))
    .sort((a, b) => b.perDevice - a.perDevice || b.total - a.total)
}
