import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { clientDetail, getClient, integrity, listClients, listEvents, listEventsPage, listImports, stats } from './db.js'
import { IngestError, ingestLog } from './ingest.js'
import { ClientError, MAX_LOGO, clearLogo, createClient, getLogo, setLogo, updateClient } from './clients.js'
import { BackupError, backupFileName, backupSummary, createBackup, decodeBackup, encodeBackup, restoreBackup } from './backup.js'

const MAX_UPLOAD = 100 * 1024 * 1024
const MAX_BACKUP = 1024 * 1024 * 1024
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' }

const REPLY = Symbol('reply')
/** Resposta com status diferente de 200 (handlers comuns devolvem só o corpo). */
const reply = (status, body) => ({ [REPLY]: true, status, body })
/** Resposta com arquivo para baixar (corpo binário). */
const attachment = (name, data, type) => ({ [REPLY]: true, status: 200, file: { name, data, type } })
/** Imagem servida inline (logo do cliente). */
const image = (data, type) => ({ [REPLY]: true, status: 200, image: { data, type } })

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    Object.assign(this, { status, extra })
  }
}

const safeDecode = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return null
  }
}

function send(req, res, status, body) {
  let data = Buffer.from(JSON.stringify(body))
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  if (data.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    data = gzipSync(data)
    headers['Content-Encoding'] = 'gzip'
  }
  res.writeHead(status, { ...headers, 'Content-Length': data.length })
  res.end(data)
}

function readRaw(req, limit = MAX_UPLOAD) {
  return new Promise((ok, fail) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      // acima do limite: para de guardar, mas lê até o fim para poder responder 413
      if (size <= limit) chunks.push(c)
    })
    req.on('end', () => (size > limit ? fail(new HttpError(413, `Arquivo maior que ${Math.round(limit / 1024 / 1024)} MB`)) : ok(Buffer.concat(chunks))))
    req.on('error', fail)
  })
}

const readBody = async (req) => (await readRaw(req)).toString('utf8')

function sendFile(res, { name, data, type }) {
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': data.length,
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'no-store',
  })
  res.end(data)
}

function sendImage(res, { data, type }) {
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
    // logo enviada pelo usuário: nunca executa nada, mesmo se aberta direto no navegador
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(data)
}

async function readJson(req) {
  const text = (await readRaw(req, 64 * 1024)).toString('utf8')
  try {
    return JSON.parse(text || '{}')
  } catch {
    throw new HttpError(400, 'Corpo da requisição não é um JSON válido')
  }
}

/** Erros de cadastro de cliente viram respostas HTTP com código para a interface. */
function clientCall(fn) {
  try {
    return fn()
  } catch (err) {
    if (err instanceof ClientError) throw new HttpError(err.status, err.message, { code: err.code })
    throw err
  }
}

/** Seções do backup na query string: ?logs=1&devices=0 (padrão: as duas). */
const sectionsParam = (q) => ({ logs: q.get('logs') !== '0', devices: q.get('devices') !== '0' })

/** Erros do backup viram respostas HTTP com código para a interface. */
function backupCall(fn) {
  try {
    return fn()
  } catch (err) {
    if (err instanceof BackupError) throw new HttpError(err.status, err.message, { code: err.code, ...err.extra })
    throw err
  }
}

const dayToTs = (day, end = false) => {
  if (!day) return undefined
  const ts = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day + 'T00:00:00Z') : NaN
  if (Number.isNaN(ts)) throw new HttpError(400, `Data inválida: ${day} (use AAAA-MM-DD)`)
  return ts + (end ? 86400000 - 1 : 0)
}

const intParam = (v, def, min, max) => {
  const n = v === null || v === '' ? def : Number(v)
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `Parâmetro inválido: ${v}`)
  return n
}

/**
 * Servidor HTTP do SDAI (sem framework): API JSON + dashboard compilado.
 * @param {{db: import('node:sqlite').DatabaseSync, dist?: string, log?: (msg: string) => void}} opts
 */
export function createApp({ db, dist = resolve('dist'), log = console.log }) {
  const client = (slug) => getClient(db, slug) ?? (() => { throw new HttpError(404, `Cliente "${slug}" não existe`) })()

  const download = (slug, q) =>
    backupCall(() => {
      const backup = createBackup(db, { client: slug, ...sectionsParam(q) })
      const sum = backupSummary(backup)
      log(`[backup] ${backup.scope.type === 'client' ? backup.scope.name : 'banco inteiro'}: ${sum.clients} cliente(s), ${sum.events} eventos`)
      return attachment(backupFileName(backup), encodeBackup(backup), 'application/gzip')
    })
  const restore = async (slug, req, q) => {
    const buf = await readRaw(req, MAX_BACKUP)
    if (!buf.length) throw new HttpError(400, 'Arquivo vazio')
    return backupCall(() => {
      const report = restoreBackup(db, decodeBackup(buf), { client: slug, ...sectionsParam(q) })
      log(`[restauração] ${slug ?? 'banco inteiro'}: ${report.inserted} novos, ${report.duplicates} já existentes, ${report.completed} completados (${report.ms} ms)`)
      return reply(201, report)
    })
  }

  const routes = [
    ['GET', '/api/health', () => ({ ok: true, ...stats(db) })],
    ['GET', '/api/backup', ({ q }) => download(undefined, q)],
    ['POST', '/api/backup', ({ req, q }) => restore(undefined, req, q)],
    ['GET', '/api/clients/:slug/backup', ({ p, q }) => download(client(p.slug).slug, q)],
    ['POST', '/api/clients/:slug/backup', ({ req, p, q }) => restore(client(p.slug).slug, req, q)],
    ['GET', '/api/clients', () => listClients(db)],
    ['GET', '/api/clients/:slug', ({ p }) => clientDetail(db, client(p.slug))],
    [
      'POST',
      '/api/clients',
      async ({ req }) => {
        const body = await readJson(req)
        const c = clientCall(() => createClient(db, body))
        log(`[clientes] cadastrado: ${c.name} (${c.slug})`)
        return reply(201, clientDetail(db, c))
      },
    ],
    [
      'PUT',
      '/api/clients/:slug',
      async ({ req, p }) => {
        const body = await readJson(req)
        return clientDetail(db, clientCall(() => updateClient(db, p.slug, body)))
      },
    ],
    [
      'GET',
      '/api/clients/:slug/logo',
      ({ p }) => {
        const logo = clientCall(() => getLogo(db, p.slug))
        if (!logo) throw new HttpError(404, 'Cliente sem logo')
        return image(logo.data, logo.type)
      },
    ],
    [
      'PUT',
      '/api/clients/:slug/logo',
      async ({ req, p }) => {
        const buf = await readRaw(req, MAX_LOGO + 1)
        clientCall(() => setLogo(db, p.slug, req.headers['content-type'], buf))
        return clientDetail(db, client(p.slug))
      },
    ],
    [
      'DELETE',
      '/api/clients/:slug/logo',
      ({ p }) => {
        clientCall(() => clearLogo(db, p.slug))
        return clientDetail(db, client(p.slug))
      },
    ],
    ['GET', '/api/clients/:slug/imports', ({ p }) => listImports(db, client(p.slug).id)],
    ['GET', '/api/clients/:slug/integrity', ({ p }) => integrity(db, client(p.slug).id)],
    [
      'GET',
      '/api/clients/:slug/events',
      ({ p, q }) => listEvents(db, client(p.slug).id, { from: dayToTs(q.get('from')), to: dayToTs(q.get('to'), true) }),
    ],
    [
      'GET',
      '/api/clients/:slug/events/page',
      ({ p, q }) =>
        listEventsPage(db, client(p.slug).id, {
          page: intParam(q.get('page'), 0, 0, 1e7),
          size: intParam(q.get('size'), 50, 1, 500),
          q: (q.get('q') || '').trim().slice(0, 100),
          siteId: q.get('site') ? intParam(q.get('site'), 0, 1, 1e9) : null,
          order: q.get('order') === 'asc' ? 'asc' : 'desc',
        }),
    ],
    [
      'POST',
      '/api/clients/:slug/imports',
      async ({ req, p }) => {
        const c = client(p.slug)
        const text = await readBody(req)
        if (!text.trim()) throw new HttpError(400, 'Arquivo vazio')
        const fileName = safeDecode(req.headers['x-file-name'] || 'log.txt') || 'log.txt'
        const siteId = req.headers['x-site-id'] ? intParam(req.headers['x-site-id'], 0, 1, 1e9) : null
        try {
          const report = ingestLog(db, text, { client: c.slug, fileName, siteId, createSite: req.headers['x-create-site'] === '1' })
          log(`[import] ${c.name} / ${report.siteName} · ${fileName}: ${report.inserted} novos, ${report.duplicates} já existentes, ${report.completed} completados (${report.ms} ms)`)
          return reply(201, report)
        } catch (err) {
          if (err instanceof IngestError) throw new HttpError(err.status, err.message, { code: err.code, ...err.extra })
          throw err
        }
      },
    ],
  ].map(([method, pattern, handler]) => ({ method, handler, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$') }))

  function serveStatic(req, res, url) {
    if (!existsSync(dist)) return false
    const path = safeDecode(url.pathname)
    if (path === null) return false
    let file = normalize(join(dist, path))
    if (!file.startsWith(dist + sep)) return false // não sai de dist/
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html') // SPA
    const immutable = file.startsWith(join(dist, 'assets') + sep)
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' })
    createReadStream(file).pipe(res)
    return true
  }

  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    try {
      for (const r of routes) {
        const m = r.method === req.method && r.re.exec(url.pathname)
        if (!m) continue
        const p = Object.fromEntries(Object.entries(m.groups ?? {}).map(([k, v]) => [k, safeDecode(v)]))
        const out = await r.handler({ req, p, q: url.searchParams })
        if (out?.[REPLY] && out.file) return sendFile(res, out.file)
        if (out?.[REPLY] && out.image) return sendImage(res, out.image)
        return out?.[REPLY] ? send(req, res, out.status, out.body) : send(req, res, 200, out)
      }
      if (url.pathname.startsWith('/api/')) throw new HttpError(404, 'Rota não encontrada')
      if (req.method === 'GET' && serveStatic(req, res, url)) return
      throw new HttpError(404, 'Não encontrado')
    } catch (err) {
      if (!err.status) console.error(err)
      send(req, res, err.status || 500, { error: err.status ? err.message : 'Erro interno ao processar a requisição', ...(err.extra ?? {}) })
    }
  })
}
