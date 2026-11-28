// Gera um log de exemplo no formato "Entire Historical Log Report" do TSW, com
// dados fictícios ("PLANTA DEMO") que reproduzem os padrões que o sistema analisa:
// detector intermitente, vizinho que falha junto, falha de placa precedida de sinais,
// cascata no laço, falha de terra, alarmes, supervisão e manutenção.
//
//   npm run sample:gen        → samples/exemplo-tsw.txt (determinístico: mesma saída sempre)
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const OUT = process.argv[2] || 'samples/exemplo-tsw.txt'
const START = Date.UTC(2026, 0, 5) // segunda-feira, 05/01/2026
const DAYS = 84 // 12 semanas
const MIN = 60000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

// PRNG determinístico (mulberry32): o arquivo gerado não muda entre execuções
let seed = 20260105
function rand() {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (a, b) => a + Math.floor(rand() * (b - a + 1))
const pick = (list) => list[Math.floor(rand() * list.length)]

// ── Instalação fictícia ─────────────────────────────────────────────────────
const AREAS = { 2: 'BLOCO A', 3: 'BLOCO B', 4: 'PRODUCAO', 5: 'UTILIDADES', 6: 'ALMOXARIFADO' }
const devices = []
for (const node of [2, 3, 4, 5, 6]) {
  for (let n = 1; n <= 30; n++) {
    const kind = n % 10 === 0 ? 'PULL STATION' : n % 7 === 0 ? 'HEAT DETECTOR' : 'SMOKE DETECTOR'
    const what = kind === 'PULL STATION' ? 'ACIONADOR MANUAL' : 'DETECTOR'
    devices.push({ dev: `${node}:M1-${n}-0`, node, label: `${AREAS[node]} ${n <= 15 ? 'TERREO' : '1PISO'} ${what} ${n}`, type: kind })
  }
}
// pontos especiais
const SUPERVISORY = { dev: '5:M1-31-0', node: 5, label: 'UTILIDADES CASA DE BOMBAS VALVULA SPRINKLER 31', type: 'SUPERVISORY MONITOR' }
const ZONE = { dev: '6:M1-32-0', node: 6, label: 'ALMOXARIFADO DOCA ZONA MONITORADA 32', type: 'FIRE MONITOR ZONE' }
const SIREN = (node) => ({ dev: `${node}:SIG1`, node, label: `${AREAS[node]} SIRENES`, type: 'VISUAL' })
const byDev = Object.fromEntries([...devices, SUPERVISORY, ZONE].map((d) => [d.dev, d]))

const events = []
const add = (ts, node, desc, type = '', state = '') => events.push({ ts: Math.round(ts / 1000) * 1000, node, desc, type, state })
const devEvent = (ts, dev, state) => {
  const d = byDev[dev]
  add(ts, d.node, `${d.dev} ${d.label}`, d.type, state)
}
const ack = (ts, kind) => {
  add(ts, 1, `${kind} GLOBAL ACKNOWLEDGE REQUEST`)
  add(ts + 1000, 1, `${kind} GLOBAL ACKNOWLEDGE`)
}

// ── Rotina operacional (ruído que o painel esconde por padrão) ──────────────
for (let d = 0; d < DAYS; d++) {
  const day = START + d * DAY
  for (let k = between(1, 3); k > 0; k--) ack(day + between(7, 18) * HOUR + between(0, 59) * MIN, 'TROUBLE')
  if (rand() < 0.3) add(day + between(8, 17) * HOUR, 1, 'P96 SYSTEM RESET REQUEST', 'UTILITY POINT', 'ON')
}

// ── Alarmes de incêndio (com silêncio, sirenes e reset) ─────────────────────
function fireAlarm(ts, dev) {
  const d = byDev[dev]
  devEvent(ts, dev, 'FIRE ALARM')
  add(ts + 2000, d.node, `${SIREN(d.node).dev} ${SIREN(d.node).label}`, 'VISUAL', 'ON')
  ack(ts + between(30, 120) * 1000, 'ALARM')
  add(ts + 3 * MIN, null, 'ALARM SILENCE REQUESTED')
  add(ts + 3 * MIN + 1000, null, 'ALARM SILENCE IN PROGRESS')
  add(ts + 3 * MIN + 2000, d.node, `${SIREN(d.node).dev} ${SIREN(d.node).label}`, 'VISUAL', 'OFF')
  add(ts + 8 * MIN, null, 'FIRE SYSTEM RESET REQUESTED')
  add(ts + 8 * MIN + 1000, null, 'FIRE SYSTEM RESET IN PROGRESS')
  add(ts + 8 * MIN + 30000, null, 'NO FIRE ALARMS PRESENT, SYSTEM RESET COMPLETE')
}
for (let k = 0; k < 18; k++) fireAlarm(START + between(0, DAYS - 1) * DAY + between(6, 20) * HOUR + between(0, 59) * MIN, pick(devices).dev)

// detector sujo que evolui para alarme falso (3:M1-5-0)
for (let d = 10; d < 40; d += between(4, 7)) devEvent(START + d * DAY + between(1, 5) * HOUR, '3:M1-5-0', 'DIRTY')
for (let d = 42; d < 60; d += between(3, 5)) devEvent(START + d * DAY + between(1, 5) * HOUR, '3:M1-5-0', 'EXCESSIVELY DIRTY')
fireAlarm(START + 61 * DAY + 3 * HOUR + 12 * MIN, '3:M1-5-0')
fireAlarm(START + 66 * DAY + 4 * HOUR + 40 * MIN, '3:M1-5-0')

// ── Detector intermitente que piora com o tempo (4:M1-12-0) ─────────────────
// rajadas de BAD ANSWER a cada ~30 s; o vizinho 4:M1-13-0 cai junto em parte delas;
// algumas rajadas terminam numa falha de placa no nó 4
const burstDays = [9, 17, 26, 33, 39, 44, 48, 52, 55, 58, 61, 63, 66, 68, 70, 72, 74, 76, 78, 80]
for (const d of burstDays) {
  const start = START + d * DAY + between(0, 20) * HOUR + between(0, 59) * MIN
  const length = between(20, d > 55 ? 240 : 90) * MIN
  const withNeighbor = rand() < 0.35
  for (let t = start; t < start + length; t += between(28, 36) * 1000) {
    devEvent(t, '4:M1-12-0', 'BAD ANSWER')
    if (withNeighbor && rand() < 0.4) devEvent(t + between(5, 40) * 1000, '4:M1-13-0', 'BAD ANSWER')
  }
  if (rand() < 0.55) add(start + length + between(5, 180) * MIN, 4, '4:1 COMMON TROUBLE POINT FOR NODE: 4', 'CARD TROUBLE STATUS', 'TROUBLE')
}
// falhas de placa sem aviso prévio (para o ranking não ser trivial)
for (const d of [5, 21, 47]) add(START + d * DAY + between(1, 22) * HOUR, 4, '4:1 COMMON TROUBLE POINT FOR NODE: 4', 'CARD TROUBLE STATUS', 'TROUBLE')
// outro detector com falha esporádica, isolada
for (const d of [12, 30, 51, 77]) devEvent(START + d * DAY + between(1, 22) * HOUR, '4:M1-22-0', 'BAD ANSWER')

// ── Cascata no laço do nó 5: o 5:M1-7-0 avisa antes, depois o laço cai ─────
for (const d of [37, 71]) {
  const drop = START + d * DAY + between(9, 15) * HOUR + between(0, 59) * MIN
  for (let k = between(4, 8); k > 0; k--) devEvent(drop - between(10, 300) * MIN, '5:M1-7-0', 'BAD ANSWER')
  ;[8, 9, 10, 11, 12, 13, 14].forEach((n, i) => devEvent(drop + i * between(4, 9) * 1000, `5:M1-${n}-0`, 'NO ANSWER'))
  add(drop + 70000, 5, '5:1 COMMON TROUBLE POINT FOR NODE: 5', 'CARD TROUBLE STATUS', 'TROUBLE')
  ack(drop + 4 * MIN, 'TROUBLE')
}

// ── Falha de terra no nó 6, precedida por circuito aberto na zona monitorada ─
for (const d of [24, 45, 69]) {
  const t = START + d * DAY + between(2, 20) * HOUR
  devEvent(t - between(20, 90) * MIN, ZONE.dev, 'OPEN CIRCUIT TROUBLE')
  add(t, 6, '6:1 COMMON TROUBLE POINT FOR NODE: 6', 'EARTH GROUND', 'TROUBLE')
}

// ── Supervisão e manutenção ─────────────────────────────────────────────────
for (const d of [3, 15, 29, 43, 57, 64, 79]) devEvent(START + d * DAY + between(6, 18) * HOUR, SUPERVISORY.dev, 'ABNORMAL')
for (const d of [20, 50]) {
  const t = START + d * DAY + 9 * HOUR
  for (const n of [16, 17, 18]) devEvent(t + n * 1000, `2:M1-${n}-0`, 'DISABLE TROUBLE')
}
// reinício da rede: todos os nós somem por alguns segundos
for (const node of [2, 3, 4, 5, 6]) add(START + 53 * DAY + 6 * HOUR + node * 1000, node, `${node}:1 COMMON TROUBLE POINT FOR NODE: ${node}`, 'NODE MISSING', 'TROUBLE')

// ── Escrita no formato do TSW ───────────────────────────────────────────────
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const DOWS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const p2 = (n) => String(n).padStart(2, '0')
const dateStr = (ts) => {
  const d = new Date(ts)
  return `${DOWS[d.getUTCDay()]} ${p2(d.getUTCDate())}-${MONTHS[d.getUTCMonth()]}-${p2(d.getUTCFullYear() % 100)}`
}
const timeStr = (ts) => new Date(ts).toISOString().slice(11, 19)

events.sort((a, b) => a.ts - b.ts)
const last = events.at(-1).ts + 3 * DAY
const lines = [
  'TSW                      Entire Historical Log Report',
  '',
  `PLANTA DEMO    TSWDEMO01   Node  1    Rev  37  ${dateStr(last)}    10:00:00`,
  '----------------------------------------------------------------------',
  `VOLUME:  ${dateStr(START)}`,
]
events.forEach((e, i) => {
  lines.push(`${String(i + 1).padEnd(7)}${timeStr(e.ts)}        ${e.desc}`)
  lines.push(`       ${dateStr(e.ts)}   ${e.node === null ? '' : `(NODE ${e.node})`}`.trimEnd())
  if (e.type) lines.push(`${' '.repeat(23)}${e.type}${' '.repeat(Math.max(2, 40 - e.type.length))}${e.state}`)
})

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, lines.join('\r\n') + '\r\n')
console.log(`${events.length} eventos → ${OUT}`)
