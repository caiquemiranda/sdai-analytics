import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDb } from './db.js'
import { createApp } from './app.js'
import { decodeBackup } from './backup.js'

const LOG = [
  'TSW                      Entire Historical Log Report',
  'PLANTA DEMO    TSWDEMO01   Node  1    Rev  37  MON 28-SEP-26    10:16:25',
  '----------------------------------------------------------------------',
  'VOLUME:  THU 27-NOV-25',
  '1      11:26:58        P83 HISTORICAL LOG VOLUME DELETED',
  '       THU 27-NOV-25   (NODE 19)',
  '                       TROUBLE POINT                           ABNORMAL',
  '2      11:27:10        4:M1-12-0 BLOCO B DETECTOR 12',
  '       FRI 28-NOV-25   (NODE 13)',
  '                       SMOKE DETECTOR                          FIRE ALARM',
].join('\r\n')

const CLIENTS = [
  ['demo', 'Planta Demo'],
  ['outro', 'Outro Cliente'],
]

describe('API HTTP', () => {
  let server, base, dir

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'sdai-api-'))
    const dist = join(dir, 'dist')
    mkdirSync(dist)
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>SDAI</title>')
    writeFileSync(join(dir, 'segredo.txt'), 'não pode vazar')
    server = createApp({ db: openDb(':memory:', { clients: CLIENTS }), dist, log: () => {} })
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
    base = `http://127.0.0.1:${server.address().port}`
  })
  afterAll(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const get = async (path) => (await fetch(base + path)).json()
  const post = (slug, body, headers = {}) =>
    fetch(`${base}/api/clients/${slug}/imports`, { method: 'POST', body, headers: { 'X-File-Name': encodeURIComponent('log de teste.txt'), ...headers } })

  it('lista os clientes da configuração, sem dados ainda', async () => {
    const clients = await get('/api/clients')
    expect(clients.map((c) => c.name)).toEqual(['Planta Demo', 'Outro Cliente'])
    expect(clients.every((c) => c.events === 0 && c.sites.length === 0)).toBe(true)
    expect((await fetch(`${base}/api/clients/acme`)).status).toBe(404)
  })

  it('importa para um cliente, ignora duplicados e registra o histórico', async () => {
    const a = await post('demo', LOG)
    expect(a.status).toBe(201)
    expect(await a.json()).toMatchObject({ fileName: 'log de teste.txt', siteName: 'PLANTA DEMO', inserted: 2, duplicates: 0 })
    expect(await (await post('demo', LOG)).json()).toMatchObject({ inserted: 0, duplicates: 2, alreadyImported: true })

    const imports = await get('/api/clients/demo/imports')
    expect(imports.map((i) => [i.fileName, i.inserted, i.siteName])).toEqual([
      ['log de teste.txt', 0, 'PLANTA DEMO'],
      ['log de teste.txt', 2, 'PLANTA DEMO'],
    ])
    expect(await get('/api/clients/demo')).toMatchObject({ events: 2, integrity: { ok: true, missing: 0 } })
  })

  it('recusa o log de um cliente em outro, com código para a interface', async () => {
    const r = await post('outro', LOG)
    expect(r.status).toBe(409)
    expect(await r.json()).toMatchObject({ code: 'other-client' })
    expect((await get('/api/clients/outro')).events).toBe(0)
  })

  it('eventos: completo (colunar) e paginado com busca', async () => {
    const all = await get('/api/clients/demo/events')
    expect(all.columns).toEqual(expect.arrayContaining(['site', 'desc', 'seq']))
    expect(all.rows).toHaveLength(2)
    const day = await get('/api/clients/demo/events?from=2025-11-28&to=2025-11-28')
    expect(day.rows.map((r) => r[all.columns.indexOf('seq')])).toEqual([2])

    const page = await get('/api/clients/demo/events/page?size=1&q=detector')
    expect(page).toMatchObject({ total: 1, size: 1 })
    expect(page.rows[0]).toMatchObject({ seq: 2, desc: '4:M1-12-0 BLOCO B DETECTOR 12', state: 'FIRE ALARM', siteName: 'PLANTA DEMO' })
    expect(page.rows[0].raw).toContain('SMOKE DETECTOR')
    expect((await get('/api/clients/demo/events/page?q=100%25')).total).toBe(0) // % é literal, não curinga
  })

  it('erros de entrada e rotas desconhecidas', async () => {
    expect((await fetch(`${base}/api/clients/demo/events?from=2026-13-01`)).status).toBe(400)
    expect((await fetch(`${base}/api/clients/demo/events/page?size=9999`)).status).toBe(400)
    expect((await post('demo', '   ')).status).toBe(400)
    expect((await post('demo', 'isto não é um log do TSW')).status).toBe(422)
    expect((await fetch(`${base}/api/nada`)).status).toBe(404)
  })

  it('backup: baixa o banco inteiro e o de um cliente, com as opções escolhidas', async () => {
    const all = await fetch(`${base}/api/backup?logs=1&devices=1`)
    expect(all.status).toBe(200)
    expect(all.headers.get('content-type')).toBe('application/gzip')
    expect(all.headers.get('content-disposition')).toMatch(/^attachment; filename="sdai-banco-\d{4}-\d{2}-\d{2}\.json\.gz"$/)
    const backup = decodeBackup(Buffer.from(await all.arrayBuffer()))
    expect(backup).toMatchObject({ scope: { type: 'all' }, sections: { logs: true, devices: true } })
    expect(backup.clients.map((c) => c.slug)).toEqual(['demo', 'outro'])

    const one = await fetch(`${base}/api/clients/demo/backup?devices=0`)
    expect(one.headers.get('content-disposition')).toContain('sdai-demo-')
    const b = decodeBackup(Buffer.from(await one.arrayBuffer()))
    expect(b).toMatchObject({ scope: { type: 'client', slug: 'demo' }, sections: { logs: true, devices: false } })

    expect((await fetch(`${base}/api/backup?logs=0&devices=0`)).status).toBe(400)
    expect((await fetch(`${base}/api/clients/acme/backup`)).status).toBe(404)
  })

  it('backup: restaurar junta sem duplicar e recusa arquivo de outro cliente', async () => {
    const gz = Buffer.from(await (await fetch(`${base}/api/clients/demo/backup`)).arrayBuffer())
    const restore = (path, body) => fetch(base + path, { method: 'POST', body, headers: { 'Content-Type': 'application/gzip' } })

    const same = await restore('/api/clients/demo/backup?logs=1&devices=1', gz)
    expect(same.status).toBe(201)
    expect(await same.json()).toMatchObject({ inserted: 0, duplicates: 2, devices: { skipped: true } })

    const wrong = await restore('/api/clients/outro/backup', gz)
    expect(wrong.status).toBe(409)
    expect(await wrong.json()).toMatchObject({ code: 'other-client' })
    expect((await get('/api/clients/outro')).events).toBe(0)

    expect(await (await restore('/api/backup', gz)).json()).toMatchObject({ inserted: 0, duplicates: 2 })
    expect((await restore('/api/backup', 'não é backup')).status).toBe(422)
    expect((await restore('/api/backup', '')).status).toBe(400)
  })

  it('serve o dashboard e não deixa sair de dist/', async () => {
    expect(await (await fetch(`${base}/analytics/demo`)).text()).toContain('<title>SDAI')
    for (const p of ['/../segredo.txt', '/%2e%2e/segredo.txt', '/..%5csegredo.txt', '/%E0%A4%A']) {
      expect(await (await fetch(base + p)).text()).not.toContain('não pode vazar')
    }
  })
})
