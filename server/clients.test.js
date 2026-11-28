import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDb, getClient, listClients } from './db.js'
import { createApp } from './app.js'
import { createBackup, restoreBackup } from './backup.js'
import { createClient, setLogo } from './clients.js'

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b9e1d70000000049454e44ae426082',
  'hex',
)
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>')

/** Banco em arquivo temporário (nunca o db/sdai.sqlite). */
function withTempFile(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'sdai-clientes-'))
  try {
    return fn(join(dir, 'banco.sqlite'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('cadastro de clientes', () => {
  let server, base
  beforeAll(async () => {
    server = createApp({ db: openDb(':memory:', { clients: [['demo', 'Planta Demo']] }), log: () => {} })
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
    base = `http://127.0.0.1:${server.address().port}`
  })
  afterAll(() => server.close())

  const json = (method, path, body) => fetch(base + path, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
  const putLogo = (body, type) => fetch(`${base}/api/clients/demo/logo`, { method: 'PUT', body, headers: { 'Content-Type': type } })

  it('cria cliente com contato e recusa dados inválidos', async () => {
    const r = await json('POST', '/api/clients', { slug: 'planta-sul', name: ' Planta Sul ', contact: { name: 'Ana', email: 'ana@exemplo.com', phone: '11 9999-0000' } })
    expect(r.status).toBe(201)
    expect(await r.json()).toMatchObject({
      slug: 'planta-sul',
      name: 'Planta Sul',
      contact: { name: 'Ana', email: 'ana@exemplo.com', phone: '11 9999-0000' },
      logoVersion: null,
      events: 0,
    })
    expect((await json('POST', '/api/clients', { slug: 'planta-sul', name: 'X' })).status).toBe(409)
    expect((await json('POST', '/api/clients', { slug: 'Planta Sul!', name: 'X' })).status).toBe(400)
    expect((await json('POST', '/api/clients', { slug: 'ok', name: '  ' })).status).toBe(400)
    expect((await json('POST', '/api/clients', { slug: 'ok2', name: 'X', contact: { email: 'sem-arroba' } })).status).toBe(400)
    expect((await fetch(base + '/api/clients', { method: 'POST', body: '{quebrado' })).status).toBe(400)
  })

  it('edita nome e contato', async () => {
    const r = await json('PUT', '/api/clients/demo', { name: 'Planta Demo Norte', contact: { name: 'Bruno' } })
    expect(await r.json()).toMatchObject({ name: 'Planta Demo Norte', contact: { name: 'Bruno', email: '', phone: '' } })
    expect((await json('PUT', '/api/clients/nada', { name: 'X' })).status).toBe(404)
  })

  it('logo: grava, serve com proteção, troca a versão e remove', async () => {
    expect((await fetch(`${base}/api/clients/demo/logo`)).status).toBe(404)
    const put = await putLogo(PNG, 'image/png')
    expect(put.status).toBe(200)
    const v1 = (await put.json()).logoVersion
    expect(v1).toBeTruthy()

    const got = await fetch(`${base}/api/clients/demo/logo`)
    expect(got.headers.get('content-type')).toBe('image/png')
    expect(got.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(Buffer.from(await got.arrayBuffer()).equals(PNG)).toBe(true)

    await new Promise((r) => setTimeout(r, 5))
    expect((await (await putLogo(SVG, 'image/svg+xml')).json()).logoVersion).not.toBe(v1)

    // tipo falso, SVG com script e arquivo grande são recusados
    expect((await putLogo(SVG, 'image/png')).status).toBe(415)
    expect((await putLogo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml')).status).toBe(415)
    expect((await putLogo(Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]), 'image/png')).status).toBe(413)

    const del = await fetch(`${base}/api/clients/demo/logo`, { method: 'DELETE' })
    expect((await del.json()).logoVersion).toBeNull()
  })

  it('o cadastro feito no sistema não é sobrescrito pela lista de clientes ao reiniciar', () => {
    withTempFile((file) => {
      const a = openDb(file, { clients: [['demo', 'Planta Demo']] })
      a.prepare("UPDATE clients SET name = 'Nome Editado' WHERE slug = 'demo'").run()
      a.close()
      const b = openDb(file, { clients: [['demo', 'Planta Demo']] })
      expect(getClient(b, 'demo').name).toBe('Nome Editado')
      b.close()
    })
  })

  it('migra um banco da versão anterior sem perder dados', () => {
    withTempFile((file) => {
      const old = new DatabaseSync(file)
      old.exec(
        "CREATE TABLE clients (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0); INSERT INTO clients (slug, name) VALUES ('velho', 'Cliente Antigo'); PRAGMA user_version = 2;",
      )
      old.close()
      const db = openDb(file, { clients: [] })
      expect(listClients(db)).toEqual([expect.objectContaining({ slug: 'velho', name: 'Cliente Antigo', contact: { name: '', email: '', phone: '' }, logoVersion: null })])
      expect(db.prepare('PRAGMA user_version').get().user_version).toBe(3)
      db.close()
    })
  })

  it('backup leva contato e logo; restaurar só preenche o que está vazio', () => {
    const src = openDb(':memory:', { clients: [] })
    createClient(src, { slug: 'alfa', name: 'Alfa', contact: { name: 'Carla' } })
    setLogo(src, 'alfa', 'image/png', PNG)
    const backup = JSON.parse(JSON.stringify(createBackup(src)))

    const dst = openDb(':memory:', { clients: [] })
    restoreBackup(dst, backup)
    const [c] = listClients(dst)
    expect(c).toMatchObject({ slug: 'alfa', contact: { name: 'Carla' } })
    expect(c.logoVersion).toBeTruthy()

    // cadastro já preenchido no destino não é trocado
    const other = openDb(':memory:', { clients: [] })
    createClient(other, { slug: 'alfa', name: 'Alfa', contact: { name: 'Daniel' } })
    restoreBackup(other, backup)
    expect(listClients(other)[0].contact.name).toBe('Daniel')
  })
})
