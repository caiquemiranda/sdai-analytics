import { describe, it, expect, beforeAll } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { openDb, getClient, listClients, listEvents, listImports, listSites, integrity } from './db.js'
import { ingestLog } from './ingest.js'
import { splitLog, toText } from './logSplit.js'
import { backupFileName, backupSummary, createBackup, decodeBackup, encodeBackup, restoreBackup } from './backup.js'

const SAMPLE = 'samples/exemplo-tsw.txt'
const CLIENTS = [
  ['demo', 'Planta Demo'],
  ['outro', 'Outro Cliente'],
]
const OTHER_LOG = [
  'TSW                      Entire Historical Log Report',
  'CLIENTE C      TSWC01      Node  1    Rev  37  MON 28-SEP-26    10:16:25',
  '----------------------------------------------------------------------',
  'VOLUME:  THU 27-NOV-25',
  '1      11:27:10        2:M1-1-0 DETECTOR 1',
  '       FRI 28-NOV-25   (NODE 2)',
  '                       SMOKE DETECTOR                          FIRE ALARM',
].join('\r\n')

const freshDb = () => openDb(':memory:', { clients: CLIENTS })
const eventsOf = (db, slug = 'demo') => {
  const { columns, rows } = listEvents(db, getClient(db, slug).id)
  const skip = new Set(['id', 'site'])
  return rows.map((r) => JSON.stringify(columns.map((c, i) => (skip.has(c) ? null : r[i])))).sort()
}
const roundTrip = (backup) => decodeBackup(encodeBackup(backup))

describe.skipIf(!existsSync(SAMPLE))('backup e restauração', () => {
  let text, source

  beforeAll(() => {
    text = readFileSync(SAMPLE, 'utf8')
    source = freshDb()
    ingestLog(source, text, { client: 'demo', fileName: 'exemplo-tsw.txt' })
    ingestLog(source, OTHER_LOG, { client: 'outro', fileName: 'outro.txt' })
  })

  it('banco inteiro: restaura num banco vazio igual ao original', () => {
    const backup = roundTrip(createBackup(source, { now: new Date('2026-11-28T12:00:00Z') }))
    expect(backupFileName(backup)).toBe('sdai-banco-2026-11-28.json.gz')
    expect(backupSummary(backup)).toMatchObject({ clients: 2, sites: 2, imports: 2 })
    expect(backup.devices).toEqual({ available: false, items: [] })

    const target = openDb(':memory:', { clients: [] })
    const r = restoreBackup(target, backup)
    expect(r).toMatchObject({ clientsCreated: 2, sitesCreated: 2, importsCreated: 2, duplicates: 0, completed: 0 })
    expect(r.inserted).toBe(backupSummary(backup).events)
    expect(r.devices.skipped).toBe(true)

    for (const slug of ['demo', 'outro']) expect(eventsOf(target, slug)).toEqual(eventsOf(source, slug))
    expect(getClient(target, 'demo').name).toBe('Planta Demo')
    expect(listSites(target, getClient(target, 'demo').id).map((s) => s.source)).toEqual(listSites(source, getClient(source, 'demo').id).map((s) => s.source))
    expect(listImports(target, getClient(target, 'demo').id).map((i) => i.fileName)).toEqual(['exemplo-tsw.txt'])
    expect(integrity(target, getClient(target, 'demo').id).ok).toBe(true)
  })

  it('restaurar de novo não duplica nada', () => {
    const backup = roundTrip(createBackup(source))
    const target = freshDb()
    restoreBackup(target, backup)
    const again = restoreBackup(target, backup)
    expect(again).toMatchObject({ inserted: 0, clientsCreated: 0, sitesCreated: 0, importsCreated: 0, completed: 0 })
    expect(again.duplicates).toBe(backupSummary(backup).events)
  })

  it('junta com o que já está no banco e completa eventos cortados', () => {
    const { header, blocks } = splitLog(text)
    const half = Math.floor(blocks.length / 2)
    const target = freshDb()
    // metade do log, com o último evento cortado (sem a linha de tipo/estado)
    const cut = blocks.slice(0, half)
    cut[cut.length - 1] = cut[cut.length - 1].slice(0, 2)
    ingestLog(target, toText(cut, header), { client: 'demo', fileName: 'metade.txt' })

    const r = restoreBackup(target, roundTrip(createBackup(source, { client: 'demo' })), { client: 'demo' })
    expect(r.completed).toBe(1)
    expect(r.duplicates).toBe(half - 1)
    expect(r.inserted).toBe(blocks.length - half)
    expect(eventsOf(target)).toEqual(eventsOf(source))
    expect(listImports(target, getClient(target, 'demo').id).map((i) => i.fileName)).toEqual(['metade.txt', 'exemplo-tsw.txt']) // pela data: a restaurada é mais antiga
  })

  it('importações antigas trazidas pelo backup não aparecem como as mais recentes', () => {
    const target = freshDb()
    ingestLog(target, OTHER_LOG, { client: 'outro', fileName: 'recente.txt' })
    const old = createBackup(source, { client: 'outro' })
    old.clients[0].sites[0].imports.rows[0][old.clients[0].sites[0].imports.columns.indexOf('imported_at')] = '2020-01-01T00:00:00.000Z'
    old.clients[0].sites[0].imports.rows[0][old.clients[0].sites[0].imports.columns.indexOf('file_sha1')] = 'outro-arquivo'
    restoreBackup(target, roundTrip(old), { client: 'outro' })
    const id = getClient(target, 'outro').id
    expect(listImports(target, id).map((i) => i.fileName)).toEqual(['recente.txt', 'outro.txt'])
    expect(listClients(target).find((c) => c.slug === 'outro').lastImport.fileName).toBe('recente.txt')
  })

  it('backup de cliente só tem aquele cliente', () => {
    const backup = createBackup(source, { client: 'demo', now: new Date('2026-11-28T12:00:00Z') })
    expect(backup.scope).toEqual({ type: 'client', slug: 'demo', name: 'Planta Demo' })
    expect(backup.clients.map((c) => c.slug)).toEqual(['demo'])
    expect(backupFileName(backup)).toBe('sdai-demo-2026-11-28.json.gz')
  })

  it('restaurar num cliente: aceita backup do banco inteiro e pega só aquele cliente', () => {
    const target = freshDb()
    const r = restoreBackup(target, roundTrip(createBackup(source)), { client: 'outro' })
    expect(r.clients.map((c) => c.slug)).toEqual(['outro'])
    expect(eventsOf(target, 'outro')).toEqual(eventsOf(source, 'outro'))
    expect(eventsOf(target, 'demo')).toEqual([])
  })

  it('recusa backup de outro cliente e painel que pertence a outro cliente, sem gravar nada', () => {
    const target = freshDb()
    expect(() => restoreBackup(target, roundTrip(createBackup(source, { client: 'demo' })), { client: 'outro' })).toThrow(
      expect.objectContaining({ status: 409, code: 'other-client' }),
    )

    // o painel da Planta Demo já está cadastrado em "outro" neste banco
    const clash = openDb(':memory:', { clients: CLIENTS })
    ingestLog(clash, text, { client: 'outro', fileName: 'x.txt' })
    const before = eventsOf(clash, 'outro').length
    expect(() => restoreBackup(clash, roundTrip(createBackup(source)))).toThrow(expect.objectContaining({ status: 409, code: 'other-client' }))
    expect(eventsOf(clash, 'outro')).toHaveLength(before)
    expect(eventsOf(clash, 'demo')).toEqual([])
  })

  it('opções: só dispositivos não mexe nos logs; nenhuma opção é erro', () => {
    const backup = createBackup(source, { logs: false, devices: true })
    expect(backup.sections).toEqual({ logs: false, devices: true })
    expect(backup.clients.every((c) => !c.sites)).toBe(true)
    expect(backupSummary(backup).events).toBe(0)

    const target = freshDb()
    const r = restoreBackup(target, roundTrip(createBackup(source)), { logs: false, devices: true })
    expect(r).toMatchObject({ inserted: 0, clientsCreated: 0, devices: { skipped: true } })
    expect(eventsOf(target)).toEqual([])

    expect(() => createBackup(source, { logs: false, devices: false })).toThrow(expect.objectContaining({ status: 400, code: 'no-section' }))
    const onlyLogs = createBackup(source, { devices: false })
    expect(onlyLogs.devices).toBeUndefined()
  })

  it('arquivo inválido ou de versão mais nova', () => {
    expect(() => decodeBackup(Buffer.from('isto não é backup'))).toThrow(expect.objectContaining({ code: 'invalid-backup' }))
    expect(() => decodeBackup(Buffer.from(JSON.stringify({ format: 'outro', clients: [] })))).toThrow(expect.objectContaining({ code: 'invalid-backup' }))
    expect(() => decodeBackup(Buffer.from(JSON.stringify({ format: 'sdai-backup', version: 99, clients: [] })))).toThrow(
      expect.objectContaining({ code: 'unsupported-version' }),
    )
    // JSON sem gzip também é aceito
    expect(decodeBackup(Buffer.from(JSON.stringify(createBackup(source, { client: 'outro' })))).scope.slug).toBe('outro')
  })
})
