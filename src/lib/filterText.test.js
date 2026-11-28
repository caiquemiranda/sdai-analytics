import { describe, it, expect } from 'vitest'
import { EMPTY_FILTERS } from './aggregate.js'
import { describeFilters, periodText } from './filterText.js'
import { safeName } from './exportImage.js'

const bounds = { min: '2026-01-05', max: '2026-03-29' }

describe('texto do recorte (legendas e relatórios)', () => {
  it('período por extenso, com hora quando houver', () => {
    expect(periodText(EMPTY_FILTERS, bounds)).toBe('todo o histórico, 05/01/2026 a 29/03/2026')
    expect(periodText({ ...EMPTY_FILTERS, from: '2026-03-01', to: '2026-03-31' }, bounds)).toBe('01/03/2026 a 31/03/2026')
    expect(periodText({ ...EMPTY_FILTERS, from: '2026-03-26', to: '2026-03-26' }, bounds)).toBe('26/03/2026')
    expect(periodText({ ...EMPTY_FILTERS, from: '2026-03-26', tFrom: '01:00', to: '2026-03-26', tTo: '05:00' }, bounds)).toBe('26/03/2026 01:00 a 26/03/2026 05:00')
  })

  it('lista só os filtros ativos', () => {
    expect(describeFilters(EMPTY_FILTERS, bounds)).toEqual(['Período: todo o histórico, 05/01/2026 a 29/03/2026'])
    const f = { ...EMPTY_FILTERS, from: '2026-03-01', to: '2026-03-31', types: ['DF', 'AM'], excl: ['4:M1-12-0'], nodes: [4], cats: ['fire'], sites: [2], hideInfo: false }
    expect(describeFilters(f, bounds, { siteNames: { 2: 'Planta Sul' } })).toEqual([
      'Período: 01/03/2026 a 31/03/2026',
      'Site: Planta Sul',
      'Categoria: Alarme de incêndio',
      'Tipo: DF (Detector de fumaça), AM (Acionador manual)',
      'Nó 4',
      'Excluídos da análise: 4:M1-12-0',
      'Inclui eventos operacionais',
    ])
  })

  it('nome de arquivo seguro', () => {
    expect(safeName('Eventos por nó · Planta Demo')).toBe('eventos-por-no-planta-demo')
    expect(safeName('???')).toBe('grafico')
  })
})
