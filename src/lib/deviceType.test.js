import { describe, it, expect } from 'vitest'
import { EMPTY_FILTERS, describeEvents, filterEvents } from './aggregate.js'
import { deviceType, typeCode, typeLabel, typeStats } from './deviceType.js'
import { filtersFromQuery, filtersToQuery } from './filterParams.js'
import { enrich } from './parser.js'

const T = Date.UTC(2026, 2, 10, 8)
let id = 0
const ev = (desc, type, state, min = 0) => enrich({ id: ++id, seq: id, ts: T + min * 60000, node: 4, desc, type, state, detail: '' })

// 2 detectores de fumaça (um deles ruidoso), 1 acionador manual, 1 detector térmico sem falha
const EVENTS = [
  ...Array.from({ length: 6 }, (_, i) => ev('4:M1-12-0 BLOCO B DF12', 'SMOKE DETECTOR', 'BAD ANSWER', i)),
  ev('4:M1-13-0 BLOCO B DF13', 'SMOKE DETECTOR', 'NO ANSWER', 10),
  ev('4:M1-20-0 BLOCO C AM20', 'PULL STATION', 'FIRE ALARM', 20),
  ev('4:M1-20-0 BLOCO C AM20', 'PULL STATION', 'NO ANSWER', 21),
  ev('4:M1-30-0 BLOCO D DT30', 'HEAT DETECTOR', 'ON', 30),
  ev('4:P1 COMMON TROUBLE', 'TROUBLE POINT', 'ABNORMAL', 40),
]

describe('tipos de dispositivo', () => {
  it('converte o tipo do TSW na sigla usada em campo', () => {
    expect(deviceType('SMOKE DETECTOR')).toEqual({ code: 'DF', label: 'Detector de fumaça', tsw: 'SMOKE DETECTOR' })
    expect(typeCode('Pull Station')).toBe('AM')
    expect(typeCode('HEAT DETECTOR')).toBe('DT')
    expect(typeCode('Quick Alert Signal')).toBe('AV')
    expect(deviceType('ALGO NOVO')).toMatchObject({ code: 'ALGO NOVO', label: 'ALGO NOVO' })
    expect(typeCode('')).toBe('—')
    expect(typeLabel('DF')).toBe('DF · Detector de fumaça')
  })

  it('filtra por tipo e exclui dispositivos da análise', () => {
    const f = { ...EMPTY_FILTERS }
    expect(filterEvents(EVENTS, { ...f, types: ['DF'] }).map((e) => e.dev)).toEqual([...Array(6).fill('4:M1-12-0'), '4:M1-13-0'])
    expect(filterEvents(EVENTS, { ...f, types: ['AM', 'DT'] }).map((e) => e.dev)).toEqual(['4:M1-20-0', '4:M1-20-0']) // DT só tem operacional
    const semRuidoso = filterEvents(EVENTS, { ...f, excl: ['4:M1-12-0'] })
    expect(semRuidoso.some((e) => e.dev === '4:M1-12-0')).toBe(false)
    expect(semRuidoso).toHaveLength(4)
  })

  it('compara tipos por ocorrências por dispositivo instalado', () => {
    const bounds = describeEvents(EVENTS)
    const rows = typeStats(filterEvents(EVENTS, EMPTY_FILTERS), bounds)
    expect(rows.map((r) => r.code)).toEqual(['DF', 'AM', 'TROUBLE POINT']) // tipos fora da tabela aparecem com o nome do TSW
    expect(rows[0]).toMatchObject({ installed: 2, affected: 2, total: 7, device: 7, perDevice: 3.5, share: 1 })
    expect(rows[1]).toMatchObject({ installed: 1, affected: 1, fire: 1, device: 1, perDevice: 2 })
    // sem o dispositivo ruidoso, o DF deixa de ser o pior
    const sem = typeStats(filterEvents(EVENTS, { ...EMPTY_FILTERS, excl: ['4:M1-12-0'] }), bounds)
    expect(sem.map((r) => [r.code, r.perDevice])).toEqual([['AM', 2], ['TROUBLE POINT', 1], ['DF', 0.5]])
  })

  it('tipo e exclusão vão para a URL e voltam', () => {
    const f = { ...EMPTY_FILTERS, types: ['DF', 'AM'], excl: ['4:M1-12-0'] }
    const q = new URLSearchParams(Object.entries(filtersToQuery(f)).filter(([, v]) => v))
    expect(q.get('tipo')).toBe('DF,AM')
    expect(q.get('excl')).toBe('4:M1-12-0')
    expect(filtersFromQuery(q)).toEqual(f)
  })
})
