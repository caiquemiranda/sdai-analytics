import { enrich } from './parser.js'

export class ApiError extends Error {
  constructor(status, body) {
    super(body.error || `Erro ${status} no servidor`)
    Object.assign(this, { status, code: body.code, body })
  }
}

async function request(path, init) {
  let res
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError(0, { error: 'Servidor do SDAI indisponível. Verifique se o backend está rodando (npm run server).' })
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, body)
  return body
}

const enc = encodeURIComponent

export const fetchClients = () => request('/api/clients')
export const fetchClient = (slug) => request(`/api/clients/${enc(slug)}`)
export const fetchImports = (slug) => request(`/api/clients/${enc(slug)}/imports`)
export const fetchEventsPage = (slug, { page = 0, size = 50, q = '', site = '', order = 'desc' } = {}) =>
  request(`/api/clients/${enc(slug)}/events/page?${new URLSearchParams({ page, size, q, site, order })}`)

// Eventos completos do cliente (para o Analytics): cacheados até a próxima importação.
const eventsCache = new Map()

export function fetchClientEvents(slug) {
  if (!eventsCache.has(slug)) {
    const p = request(`/api/clients/${enc(slug)}/events`).then(({ columns, rows }) =>
      rows.map((r) => {
        const e = {}
        for (let i = 0; i < columns.length; i++) e[columns[i]] = r[i]
        return enrich(e)
      }),
    )
    p.catch(() => eventsCache.delete(slug))
    eventsCache.set(slug, p)
  }
  return eventsCache.get(slug)
}

/** Envia o log; o backend grava só o que é novo. */
export async function uploadLog(slug, file, { siteId, createSite } = {}) {
  const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'X-File-Name': enc(file.name) }
  if (siteId) headers['X-Site-Id'] = String(siteId)
  if (createSite) headers['X-Create-Site'] = '1'
  const report = await request(`/api/clients/${enc(slug)}/imports`, { method: 'POST', headers, body: await file.text() })
  eventsCache.delete(slug)
  return report
}

// ── Backup ──────────────────────────────────────────────────────────────────

const backupPath = (slug) => (slug ? `/api/clients/${enc(slug)}/backup` : '/api/backup')
const sectionsQuery = ({ logs, devices }) => new URLSearchParams({ logs: logs ? '1' : '0', devices: devices ? '1' : '0' })

/**
 * Baixa o backup (do banco inteiro, sem slug, ou de um cliente) e entrega o arquivo ao navegador.
 * @returns {Promise<{ fileName: string, size: number }>}
 */
export async function downloadBackup({ slug, logs, devices }) {
  let res
  try {
    res = await fetch(`${backupPath(slug)}?${sectionsQuery({ logs, devices })}`)
  } catch {
    throw new ApiError(0, { error: 'Servidor do SDAI indisponível. Verifique se o backend está rodando (npm run server).' })
  }
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({})))
  const fileName = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] ?? 'sdai-backup.json.gz'
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { fileName, size: blob.size }
}

/** Envia um backup para o sistema: junta com o banco, nunca apaga. */
export async function restoreBackup({ slug, file, logs, devices }) {
  const report = await request(`${backupPath(slug)}?${sectionsQuery({ logs, devices })}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/gzip' },
    body: file,
  })
  if (slug) eventsCache.delete(slug)
  else eventsCache.clear()
  return report
}

// ── Cadastro de clientes ────────────────────────────────────────────────────

const jsonInit = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const createClient = (data) => request('/api/clients', jsonInit('POST', data))
export const updateClient = (slug, data) => request(`/api/clients/${enc(slug)}`, jsonInit('PUT', data))
export const uploadLogo = (slug, file) => request(`/api/clients/${enc(slug)}/logo`, { method: 'PUT', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file })
export const removeLogo = (slug) => request(`/api/clients/${enc(slug)}/logo`, { method: 'DELETE' })

/** URL da logo (ou null); a versão na URL renova o cache quando a logo muda. */
export const logoUrl = (client) => (client?.logoVersion ? `/api/clients/${enc(client.slug)}/logo?v=${enc(client.logoVersion)}` : null)
