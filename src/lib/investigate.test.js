import { describe, it, expect } from 'vitest'
import { detectEpisodes, precursors, suspects } from './investigate.js'
import { HOUR, T, ev } from './__fixtures__/events.js'

describe('investigação de falhas de laço', () => {
  const base = [
    // sinais antes: 38-0 intermitente horas antes da queda
    ev('2026-09-17T05:00:00', '4:M1-12-0', 'BAD ANSWER'),
    ev('2026-09-17T05:00:45', '4:M1-12-0', 'BAD ANSWER'),
    ev('2026-09-17T06:30:00', '4:M1-12-0', 'BAD ANSWER'),
    // ruído de outro nó não pode contar
    ev('2026-09-17T06:40:00', '11:M1-5-0', 'NO ANSWER'),
    // a queda: 4 dispositivos do laço 4:M1 sem resposta em 1 min
    ev('2026-09-17T07:33:00', '4:M1-20-0', 'NO ANSWER'),
    ev('2026-09-17T07:33:20', '4:M1-21-0', 'NO ANSWER'),
    ev('2026-09-17T07:33:40', '4:M1-22-0', 'NO ANSWER'),
    ev('2026-09-17T07:34:00', '4:M1-23-0', 'NO ANSWER'),
    // trouble de placa no mesmo nó, depois
    ev('2026-09-17T07:35:00', '4:1', 'TROUBLE', 'CARD TROUBLE STATUS', { desc: '4:1 COMMON TROUBLE POINT FOR NODE: 4' }),
  ].sort((a, b) => a.ts - b.ts)

  it('detecta cascata (com a ordem de queda) e falha de placa', () => {
    const eps = detectEpisodes(base)
    const cascade = eps.find((e) => e.kind === 'cascade')
    expect(cascade).toMatchObject({ node: 4, loop: '4:M1', start: T('2026-09-17T07:33:00'), count: 4 })
    expect(cascade.devices.map((d) => d.dev)).toEqual(['4:M1-20-0', '4:M1-21-0', '4:M1-22-0', '4:M1-23-0'])
    expect(eps.find((e) => e.kind === 'card')).toMatchObject({ node: 4, count: 1 })
  })
  it('2 dispositivos não formam cascata', () => {
    expect(detectEpisodes(base.filter((e) => !['4:M1-22-0', '4:M1-23-0'].includes(e.dev))).some((e) => e.kind === 'cascade')).toBe(false)
  })
  it('precursores: só o mesmo nó/laço, só dentro da janela, ordenados por sinais', () => {
    const cascade = detectEpisodes(base).find((e) => e.kind === 'cascade')
    expect(precursors(base, cascade, 24 * HOUR).map((p) => [p.dev, p.count, p.leadMin])).toEqual([['4:M1-12-0', 3, 63]])
    expect(precursors(base, cascade, HOUR)).toEqual([]) // o último sinal foi 63 min antes: fora de 1 h
    expect(precursors(base, cascade, 2 * HOUR).map((p) => [p.dev, p.count])).toEqual([['4:M1-12-0', 1]]) // só o das 06:30 entra em 2 h
  })
  it('suspeitos: aparece antes dos 2 episódios do nó 4', () => {
    const s = suspects(base, detectEpisodes(base), 24 * HOUR)
    expect(s[0]).toMatchObject({ dev: '4:M1-12-0', episodes: 2, nodeEpisodes: 2, share: 1 })
  })
})
