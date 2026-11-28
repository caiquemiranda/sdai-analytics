import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { parseLog } from './parser.js'
import { categorize } from './classify.js'
import { SAMPLE } from './__fixtures__/tsw.js'

describe('parseLog — formatos de bloco', () => {
  const { events, meta } = parseLog(SAMPLE)
  const byId = (id) => events.find((e) => e.id === id)

  it('lê o cabeçalho do relatório', () => {
    expect(meta).toMatchObject({ site: 'PLANTA DEMO', panel: 'TSWDEMO01', node: 19, rev: 37 })
  })
  it('conta todos os eventos', () => {
    expect(events).toHaveLength(9)
  })
  it('descrição quebrada em 2 linhas antes da data', () => {
    expect(byId(1).desc).toBe('P83 HISTORICAL LOG VOLUME DELETED TROUBLE')
    expect(byId(9).desc).toBe('[INSTALL] 13:M1-52-0 ADDED TO INSTALL MODE')
  })
  it('tipo + estado separados por 2+ espaços', () => {
    expect(byId(1)).toMatchObject({ type: 'TROUBLE POINT', state: 'ABNORMAL', node: 19 })
  })
  it('bloco sem tipo/estado (acknowledge)', () => {
    expect(byId(2)).toMatchObject({ type: '', state: '', cat: 'info' })
  })
  it('"NODE 0" sem parênteses e data sem nó', () => {
    expect(byId(3).node).toBe(0)
    expect(byId(5).node).toBeNull()
  })
  it('extrai o endereço do dispositivo', () => {
    expect(byId(4)).toMatchObject({ dev: '13:M1-38-0', label: 'BLOCO B DETECTOR 38', cat: 'device' })
    expect(byId(9).dev).toBe('13:M1-52-0')
  })
  it('detalhe livre (operador/licença) não vira tipo/estado', () => {
    expect(byId(6)).toMatchObject({ type: '', state: '', detail: 'OPERATOR: NO OPERATOR LICENSE STATE CHANGE DETECTED' })
    expect(byId(8).detail).toContain('Windows Volume')
  })
  it('linha de data com lixo do SO (crash) mantém a data', () => {
    expect(byId(7)).toMatchObject({ day: '2025-12-25', node: null, cat: 'trouble' })
  })
  it('data/hora em relógio de parede, sem deslocamento de fuso', () => {
    expect(new Date(byId(1).ts).toISOString()).toBe('2025-11-27T11:26:58.000Z')
    expect(byId(4)).toMatchObject({ day: '2025-11-28', hour: 11, dow: 5 })
  })
  it('avisa sobre IDs fora de sequência', () => {
    const gap = SAMPLE.replace(/^2 {6}/m, '20     ')
    expect(parseLog(gap).warnings.join()).toMatch(/salto/)
  })
})

describe('categorize', () => {
  it.each([
    [{ type: 'SMOKE DETECTOR', state: 'FIRE ALARM', desc: '' }, 'fire'],
    [{ type: 'PULL STATION', state: 'FIRE ALARM', desc: '' }, 'fire'],
    [{ type: 'SMOKE DETECTOR', state: 'NO ANSWER', desc: '' }, 'device'],
    [{ type: 'SMOKE DETECTOR', state: 'HEAD MISSING', desc: '' }, 'device'],
    [{ type: 'SUPERVISORY MONITOR', state: 'ABNORMAL', desc: '' }, 'supervisory'],
    [{ type: 'SUPERVISORY MONITOR', state: 'OPEN CIRCUIT TROUBLE', desc: '' }, 'trouble'],
    [{ type: 'EARTH GROUND', state: 'TROUBLE', desc: '' }, 'trouble'],
    [{ type: 'NETWORK CARD STATUS', state: 'TROUBLE', desc: '' }, 'trouble'],
    [{ type: 'SYSTEM PSEUDO STATUS', state: 'TROUBLE', desc: '' }, 'info'],
    [{ type: 'UTILITY POINT', state: 'ON', desc: '' }, 'info'],
    [{ type: 'VISUAL', state: 'OFF', desc: '' }, 'info'],
    [{ type: '', state: '', desc: 'CRASH:  Fatal Operating System Error detected' }, 'trouble'],
    [{ type: '', state: '', desc: 'TROUBLE GLOBAL ACKNOWLEDGE' }, 'info'],
  ])('%j → %s', (ev, cat) => expect(categorize(ev)).toBe(cat))
})

const REAL = 'samples/exemplo-tsw.txt'
describe.skipIf(!existsSync(REAL))('log de exemplo completo (samples/exemplo-tsw.txt)', () => {
  const text = existsSync(REAL) ? readFileSync(REAL, 'utf8') : ''
  const { events, warnings } = parseLog(text)
  it('um evento por cabeçalho de bloco, sem avisos', () => {
    const headers = text.split(/\r?\n/).filter((l) => /^\d+\s+\d{2}:\d{2}:\d{2}/.test(l)).length
    expect(events).toHaveLength(headers)
    expect(warnings).toEqual([])
  })
  it('IDs únicos e datas válidas', () => {
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length)
    expect(events.every((e) => Number.isFinite(e.ts))).toBe(true)
  })
  it('nenhum evento de campo fica sem tipo', () => {
    expect(events.filter((e) => !e.type && e.cat !== 'info' && !/CRASH|SHUTDOWN/.test(e.desc))).toEqual([])
  })
})
