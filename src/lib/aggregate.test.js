import { describe, it, expect } from 'vitest'
import { parseLog } from './parser.js'
import { EMPTY_FILTERS, buildSeries, delta, describeEvents, filterEvents, filtersForRange, pickGranularity, previousRange, rangeOf, summarize } from './aggregate.js'
import { filtersFromQuery, filtersToQuery } from './filterParams.js'
import { eventsToCsv } from './csv.js'
import { SAMPLE } from './__fixtures__/tsw.js'
import { HOUR, T, ev } from './__fixtures__/events.js'

describe('aggregate', () => {
  const { events } = parseLog(SAMPLE)
  const bounds = describeEvents(events)

  it('descreve limites do log', () => {
    expect(bounds).toMatchObject({ min: '2025-11-27', max: '2026-05-15' })
    expect(bounds.nodes).toEqual([-1, 0, 13, 19])
  })
  it('filtra por período inclusivo, nó e categoria', () => {
    const f = { ...EMPTY_FILTERS, hideInfo: false }
    expect(filterEvents(events, { ...f, from: '2025-11-28', to: '2025-11-28' })).toHaveLength(2)
    expect(filterEvents(events, { ...f, nodes: [13] })).toHaveLength(2)
    expect(filterEvents(events, { ...f, cats: ['device'] })).toHaveLength(1)
    expect(filterEvents(events, { ...f, nodes: [-1] }).map((e) => e.id)).toEqual([5, 7])
  })
  it('oculta operacional por padrão, mas não se a categoria for pedida', () => {
    expect(filterEvents(events, EMPTY_FILTERS).every((e) => e.cat !== 'info')).toBe(true)
    expect(filterEvents(events, { ...EMPTY_FILTERS, cats: ['info'] }).length).toBeGreaterThan(0)
  })
  it('busca por texto', () => {
    expect(filterEvents(events, { ...EMPTY_FILTERS, hideInfo: false, search: 'detector 38' })).toHaveLength(1)
  })
  it('summarize soma por categoria e preenche a série temporal sem buracos', () => {
    const s = summarize(events, EMPTY_FILTERS, bounds)
    expect(s.total).toBe(9)
    expect(Object.values(s.byCat).reduce((a, c) => a + c.count, 0)).toBe(9)
    expect(s.series.weekly).toBe(true)
    expect(s.series.reduce((a, b) => a + b.info + b.fire + b.device + b.supervisory + b.trouble, 0)).toBe(9)
    expect(s.heat.flat().reduce((a, b) => a + b, 0)).toBe(9)
  })
  it('período anterior tem o mesmo tamanho e some quando não há dados antes', () => {
    const f = { ...EMPTY_FILTERS, from: '2026-05-10', to: '2026-05-15' }
    const prev = previousRange(f, bounds)
    expect(new Date(prev.to).toISOString().slice(0, 10)).toBe('2026-05-09')
    expect(previousRange(EMPTY_FILTERS, bounds)).toBeNull()
  })
  it('delta', () => {
    expect(delta(150, 100)).toBe(50)
    expect(delta(5, 0)).toBeNull()
    expect(delta(0, 0)).toBe(0)
    expect(delta(5, null)).toBeNull()
  })
})

describe('csv', () => {
  it('exporta com BOM, ; e uma linha por evento', () => {
    const { events } = parseLog(SAMPLE)
    const csv = eventsToCsv(events.slice(0, 2))
    expect(csv.startsWith('﻿id;data_hora')).toBe(true)
    expect(csv.split('\r\n')).toHaveLength(3)
  })
})

describe('período com hora', () => {
  it('rangeOf usa a hora quando há data e o dia inteiro quando não há', () => {
    expect(rangeOf({ ...EMPTY_FILTERS, from: '2026-09-17', to: '2026-09-17' })).toEqual({ from: T('2026-09-17T00:00:00'), to: T('2026-09-17T23:59:59.999') })
    expect(rangeOf({ ...EMPTY_FILTERS, from: '2026-09-17', tFrom: '07:30', to: '2026-09-17', tTo: '12:15' })).toEqual({
      from: T('2026-09-17T07:30:00'),
      to: T('2026-09-17T12:15:59.999'),
    })
  })
  it('filtersForRange devolve só datas para dias inteiros e hora para trechos', () => {
    expect(filtersForRange(T('2026-09-17T00:00:00'), T('2026-09-17T23:59:59.999'))).toEqual({ from: '2026-09-17', to: '2026-09-17', tFrom: '', tTo: '' })
    expect(filtersForRange(T('2026-09-17T07:30:00'), T('2026-09-17T07:44:59.999'))).toEqual({ from: '2026-09-17', to: '2026-09-17', tFrom: '07:30', tTo: '07:44' })
  })
  it('filtra por janela de horas que atravessa a meia-noite', () => {
    const list = [ev('2026-09-16T22:59:00', '4:M1-12-0', 'BAD ANSWER'), ev('2026-09-16T23:30:00', '4:M1-12-0', 'BAD ANSWER'), ev('2026-09-17T01:00:00', '4:M1-12-0', 'BAD ANSWER')]
    const f = { ...EMPTY_FILTERS, from: '2026-09-16', tFrom: '23:00', to: '2026-09-17', tTo: '00:59' }
    expect(filterEvents(list, f).map((e) => e.ts)).toEqual([T('2026-09-16T23:30:00')])
  })
  it('período anterior respeita a janela de horas', () => {
    const f = { ...EMPTY_FILTERS, from: '2026-09-17', tFrom: '10:00', to: '2026-09-17', tTo: '10:59' }
    expect(previousRange(f, { min: '2026-01-01', max: '2026-09-30' })).toEqual({ from: T('2026-09-17T09:00:00'), to: T('2026-09-17T09:59:59.999') })
  })
  it('URL ida e volta, incluindo hora e dispositivo', () => {
    const f = { ...EMPTY_FILTERS, from: '2026-09-17', tFrom: '07:30', to: '2026-09-17', tTo: '12:15', devs: ['4:M1-12-0', '4:M1-13-0'] }
    const q = new URLSearchParams(Object.entries(filtersToQuery(f)).filter(([, v]) => v))
    expect(filtersFromQuery(q)).toEqual(f)
    expect(filtersFromQuery(new URLSearchParams('hde=07:30&de=lixo')).tFrom).toBe('') // hora sem data válida é ignorada
  })
})

describe('linha do tempo em escalas finas', () => {
  it('escolhe a escala automática pela duração e recusa escalas com barras demais', () => {
    expect(pickGranularity(HOUR, 'auto').key).toBe('min')
    expect(pickGranularity(24 * HOUR, 'auto').key).toBe('15min')
    expect(pickGranularity(5 * 24 * HOUR, 'auto').key).toBe('hora')
    expect(pickGranularity(300 * 24 * HOUR, 'auto').key).toBe('semana')
    expect(pickGranularity(300 * 24 * HOUR, 'min').key).toBe('semana') // 1 min em 300 dias: barras demais
    expect(pickGranularity(24 * HOUR, '5min').key).toBe('5min')
  })
  it('eventos fora do período do filtro (comparação com o anterior) não quebram a série', () => {
    const f = { ...EMPTY_FILTERS, from: '2026-09-17', to: '2026-09-17' }
    const prevDay = [ev('2026-09-16T10:00:00', '4:M1-12-0', 'BAD ANSWER')]
    expect(() => buildSeries(prevDay, f)).not.toThrow()
    expect(buildSeries(prevDay, f).reduce((a, b) => a + b.device, 0)).toBe(1)
    expect(summarize(prevDay, f, {}, 'auto', { withSeries: false }).series).toEqual([])
  })
  it('um dia em 15 min: 96 baldes contínuos, contagem preservada', () => {
    const list = [ev('2026-09-17T07:33:53', '4:M1-12-0', 'BAD ANSWER'), ev('2026-09-17T07:40:00', '4:M1-12-0', 'BAD ANSWER'), ev('2026-09-17T12:11:12', '4:M1-6-0', 'BAD ANSWER')]
    const s = buildSeries(list, { ...EMPTY_FILTERS, from: '2026-09-17', to: '2026-09-17' })
    expect(s.gran.key).toBe('15min')
    expect(s).toHaveLength(96)
    expect(s.find((b) => b.key === T('2026-09-17T07:30:00')).device).toBe(2)
    expect(s.reduce((a, b) => a + b.device, 0)).toBe(3)
  })
})
