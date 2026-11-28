import { describe, it, expect } from 'vitest'
import { EMPTY_FILTERS, filterEvents } from './aggregate.js'
import { deviceProfile, neighbors, parseAddress } from './device.js'
import { ev } from './__fixtures__/events.js'

describe('dispositivo', () => {
  it('lê o endereço do Simplex', () => {
    expect(parseAddress('4:M1-12-0')).toMatchObject({ node: 4, loop: 'M1', device: 12, loopKey: '4:M1' })
    expect(parseAddress('8:P212')).toBeNull()
  })
  it('filtro de dispositivo e perfil: intervalos curtos, rajada e calendário', () => {
    const list = [
      ev('2026-09-17T07:00:00', '4:M1-12-0', 'BAD ANSWER'),
      ev('2026-09-17T07:00:40', '4:M1-12-0', 'BAD ANSWER'),
      ev('2026-09-17T07:01:30', '4:M1-12-0', 'BAD ANSWER'),
      ev('2026-09-18T09:00:00', '4:M1-12-0', 'BAD ANSWER'),
      ev('2026-09-17T07:00:30', '4:M1-13-0', 'BAD ANSWER'),
    ]
    const mine = filterEvents(list, { ...EMPTY_FILTERS, devs: ['4:M1-12-0'] })
    expect(mine).toHaveLength(4)
    const p = deviceProfile(list, mine, '4:M1-12-0')
    expect(p).toMatchObject({ count: 4, days: 2, label: 'DISPOSITIVO 4:M1-12-0', type: 'SMOKE DETECTOR' })
    expect(p.burst1h.count).toBe(3)
    expect(p.intervals.find((b) => b.label === '< 1 min').count).toBe(2)
    expect(p.history.perDay.get('2026-09-17')).toBe(3)
    expect(p.neighbors[0]).toMatchObject({ dev: '4:M1-13-0', together: 3 })
  })
  it('vizinhos só do mesmo nó e dentro da janela', () => {
    const list = [ev('2026-09-17T07:00:00', '4:M1-12-0', 'BAD ANSWER'), ev('2026-09-17T07:00:30', '11:M1-5-0', 'NO ANSWER'), ev('2026-09-17T07:10:00', '4:M1-6-0', 'NO ANSWER')]
    expect(neighbors(list, [list[0]], '4:M1-12-0')).toEqual([])
  })
})
