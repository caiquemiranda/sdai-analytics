import { describe, it, expect } from 'vitest'
import { packRows, toRows } from './reportLayout.js'

const s = (id, span = 'full') => ({ id, span })

describe('diagramação do relatório', () => {
  it('junta pares de meia largura e estica a meia largura sozinha', () => {
    const rows = toRows([s('cab'), s('nos', 'half'), s('quando', 'half'), s('fire', 'half'), s('tipos'), s('device', 'half')])
    expect(rows.map((r) => r.key)).toEqual(['cab', 'nos+quando', 'fire', 'tipos', 'device'])
  })

  it('distribui as linhas em páginas sem quebrar nenhuma', () => {
    expect(packRows([300, 300, 300, 300], 1000, 20)).toEqual([[0, 1, 2], [3]])
    expect(packRows([500, 480], 1000, 20)).toEqual([[0, 1]]) // 500 + 20 + 480 = 1000 cabe
    expect(packRows([500, 481], 1000, 20)).toEqual([[0], [1]])
    expect(packRows([1500, 100], 1000, 20)).toEqual([[0], [1]]) // maior que a página: vai sozinha
    expect(packRows([], 1000, 20)).toEqual([])
  })
})
