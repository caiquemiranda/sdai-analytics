import { getClient } from './db.js'

/**
 * Cadastro de clientes (painel admin): nome, contato e logo.
 *
 * O config/clients.json só cadastra clientes novos na subida do servidor; depois
 * disso o que vale é o banco, então o que for editado aqui não é sobrescrito.
 */

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/
export const MAX_LOGO = 1024 * 1024
export const LOGO_TYPES = {
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/webp': null, // RIFF....WEBP, conferido à parte
  'image/svg+xml': null, // texto, conferido à parte
}

export class ClientError extends Error {
  constructor(status, code, message) {
    super(message)
    Object.assign(this, { status, code })
  }
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Valida e normaliza os dados do formulário. */
function cleanInput({ name, contact = {} } = {}) {
  const out = {
    name: text(name, 80),
    contact: { name: text(contact.name, 80), email: text(contact.email, 120), phone: text(contact.phone, 40) },
  }
  if (!out.name) throw new ClientError(400, 'invalid', 'Informe o nome do cliente')
  if (out.contact.email && !EMAIL_RE.test(out.contact.email)) throw new ClientError(400, 'invalid', 'E-mail do contato inválido')
  return out
}

const needClient = (db, slug) => getClient(db, slug) ?? (() => { throw new ClientError(404, 'not-found', `Cliente "${slug}" não existe`) })()

/** Cria um cliente. O slug vai nos endereços (/analytics/<slug>) e não muda depois. */
export function createClient(db, { slug, ...input }) {
  const s = text(slug, 40).toLowerCase()
  if (!SLUG_RE.test(s)) throw new ClientError(400, 'invalid', 'Identificador inválido: use letras minúsculas, números e hífen (ex.: planta-sul)')
  if (getClient(db, s)) throw new ClientError(409, 'exists', `Já existe um cliente com o identificador "${s}"`)
  const c = cleanInput(input)
  db.prepare('INSERT INTO clients (slug, name, sort, info, updated_at) VALUES (?, ?, (SELECT COALESCE(MAX(sort), -1) + 1 FROM clients), ?, ?)').run(
    s,
    c.name,
    JSON.stringify({ contact: c.contact }),
    new Date().toISOString(),
  )
  return getClient(db, s)
}

/** Atualiza nome e contato. */
export function updateClient(db, slug, input) {
  const cur = needClient(db, slug)
  const c = cleanInput(input)
  let info = {}
  try {
    info = JSON.parse(cur.info || '{}')
  } catch {
    /* recomeça o cadastro */
  }
  db.prepare('UPDATE clients SET name = ?, info = ? WHERE id = ?').run(c.name, JSON.stringify({ ...info, contact: c.contact }), cur.id)
  return getClient(db, slug)
}

/** Confere se os bytes são mesmo do tipo declarado (não confia só no cabeçalho). */
function sniff(type, buf) {
  if (!(type in LOGO_TYPES)) return false
  if (type === 'image/webp') return buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP'
  if (type === 'image/svg+xml') {
    const head = buf.subarray(0, 2048).toString('utf8')
    return /<svg[\s>]/i.test(head) && !/<script|\son\w+\s*=|javascript:/i.test(buf.toString('utf8'))
  }
  return LOGO_TYPES[type].every((b, i) => buf[i] === b)
}

/** Grava a logo (PNG, JPG, WEBP ou SVG sem script, até 1 MB). */
export function setLogo(db, slug, type, buf) {
  const cur = needClient(db, slug)
  const t = (type || '').split(';')[0].trim().toLowerCase()
  if (!buf?.length) throw new ClientError(400, 'invalid', 'Arquivo vazio')
  if (buf.length > MAX_LOGO) throw new ClientError(413, 'too-large', 'Logo maior que 1 MB: reduza a imagem')
  if (!sniff(t, buf)) throw new ClientError(415, 'bad-type', 'Formato não aceito: use PNG, JPG, WEBP ou SVG (sem scripts)')
  db.prepare('UPDATE clients SET logo = ?, logo_type = ?, updated_at = ? WHERE id = ?').run(buf, t, new Date().toISOString(), cur.id)
}

export function clearLogo(db, slug) {
  const cur = needClient(db, slug)
  db.prepare('UPDATE clients SET logo = NULL, logo_type = NULL, updated_at = ? WHERE id = ?').run(new Date().toISOString(), cur.id)
}

/** { type, data } ou null. */
export function getLogo(db, slug) {
  const r = db.prepare('SELECT logo, logo_type FROM clients WHERE slug = ?').get(slug)
  if (!r) throw new ClientError(404, 'not-found', `Cliente "${slug}" não existe`)
  return r.logo_type ? { type: r.logo_type, data: Buffer.from(r.logo) } : null
}
