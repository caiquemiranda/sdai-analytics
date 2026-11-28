import { gunzipSync, gzipSync } from 'node:zlib'
import { getClient, transaction } from './db.js'

/**
 * Backup e restauração do banco (inteiro ou de um cliente).
 *
 * O arquivo é um JSON compactado com gzip (.json.gz), legível e independente da
 * versão do SQLite. Ele tem seções que podem ser escolhidas na hora de gerar e
 * na hora de restaurar:
 *  - logs: sites (painéis), histórico de importações e todos os eventos;
 *  - dispositivos: cadastro de dispositivos. A seção já existe no formato, mas o
 *    cadastro ainda não está disponível no sistema, então ela vai vazia e é
 *    ignorada na restauração.
 *
 * O cadastro do cliente (contato e logo) vai junto. Na restauração ele só
 * preenche o que estiver vazio no banco: um cadastro já feito não é trocado.
 *
 * Restaurar nunca apaga nem sobrescreve nada: junta o backup com o que já está
 * no banco, com a mesma identidade de evento da importação de logs (site + uid).
 * Eventos que estavam cortados no banco são completados pelo backup.
 */

export const BACKUP_FORMAT = 'sdai-backup'
export const BACKUP_VERSION = 1
const MAX_UNZIPPED = 2 * 1024 ** 3

const EVENT_COLS = ['uid', 'ckey', 'vol', 'seq', 'ts', 'node', 'descr', 'type', 'state', 'detail', 'raw', 'import_id']
const IMPORT_COLS = ['id', 'file_name', 'file_sha1', 'imported_at', 'meta', 'parsed', 'inserted', 'duplicates', 'completed', 'seq_offset', 'first_ts', 'last_ts', 'warnings']

export class BackupError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message)
    Object.assign(this, { status, code, extra })
  }
}

/** Seções escolhidas: pelo menos uma. */
export function normalizeSections({ logs = true, devices = true } = {}) {
  if (!logs && !devices) throw new BackupError(400, 'no-section', 'Escolha pelo menos uma opção: Logs ou Dispositivos')
  return { logs: !!logs, devices: !!devices }
}

// ── Gerar ───────────────────────────────────────────────────────────────────

/**
 * Monta o backup.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ client?: string, logs?: boolean, devices?: boolean, now?: Date }} opts
 *   client: slug do cliente; sem ele, o banco inteiro.
 */
export function createBackup(db, { client: slug, now = new Date(), ...sections } = {}) {
  const want = normalizeSections(sections)
  const only = slug ? getClient(db, slug) : null
  if (slug && !only) throw new BackupError(404, 'not-found', `Cliente "${slug}" não existe`)

  // leitura dentro de uma transação: o backup é uma foto consistente do banco
  return transaction(db, () => {
    const clients = (only ? [only] : db.prepare('SELECT * FROM clients ORDER BY sort, name').all()).map((c) => {
      const out = { slug: c.slug, name: c.name, sort: c.sort, info: c.info ?? '{}' }
      if (c.logo_type) Object.assign(out, { logo: Buffer.from(c.logo).toString('base64'), logoType: c.logo_type })
      if (want.logs) {
        out.sites = db
          .prepare('SELECT * FROM sites WHERE client_id = ? ORDER BY id')
          .all(c.id)
          .map((s) => ({
            name: s.name,
            source: s.source,
            createdAt: s.created_at,
            imports: {
              columns: IMPORT_COLS,
              rows: db.prepare(`SELECT ${IMPORT_COLS.join(', ')} FROM imports WHERE site_id = ? ORDER BY id`).all(s.id).map((r) => IMPORT_COLS.map((k) => r[k])),
            },
            events: {
              columns: EVENT_COLS,
              rows: db
                .prepare(`SELECT ${EVENT_COLS.join(', ')} FROM events WHERE site_id = ? ORDER BY id`)
                .all(s.id)
                .map((r) => EVENT_COLS.map((k) => r[k])),
            },
          }))
      }
      return out
    })

    const backup = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      createdAt: now.toISOString(),
      scope: only ? { type: 'client', slug: only.slug, name: only.name } : { type: 'all' },
      sections: want,
      clients,
    }
    if (want.devices) backup.devices = { available: false, items: [] }
    return backup
  })
}

/** Resumo do conteúdo (para relatório e nome de arquivo). */
export function backupSummary(backup) {
  const sites = (backup.clients ?? []).flatMap((c) => c.sites ?? [])
  return {
    clients: backup.clients?.length ?? 0,
    sites: sites.length,
    imports: sites.reduce((n, s) => n + (s.imports?.rows.length ?? 0), 0),
    events: sites.reduce((n, s) => n + (s.events?.rows.length ?? 0), 0),
    devices: backup.devices?.items.length ?? 0,
  }
}

export const encodeBackup = (backup) => gzipSync(Buffer.from(JSON.stringify(backup)))

/** Lê um backup (.json.gz ou .json). */
export function decodeBackup(buf) {
  let data
  try {
    const raw = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf, { maxOutputLength: MAX_UNZIPPED }) : buf
    data = JSON.parse(raw.toString('utf8'))
  } catch {
    throw new BackupError(422, 'invalid-backup', 'O arquivo não é um backup do SDAI (esperado .json.gz gerado pelo sistema)')
  }
  if (data?.format !== BACKUP_FORMAT || !Array.isArray(data.clients)) {
    throw new BackupError(422, 'invalid-backup', 'O arquivo não é um backup do SDAI (esperado .json.gz gerado pelo sistema)')
  }
  if (!Number.isInteger(data.version) || data.version > BACKUP_VERSION) {
    throw new BackupError(422, 'unsupported-version', `Backup na versão ${data.version}, mais nova que a deste sistema (${BACKUP_VERSION}). Atualize o SDAI antes de restaurar.`)
  }
  return data
}

/** Nome sugerido do arquivo: sdai-banco-AAAA-MM-DD.json.gz ou sdai-<cliente>-AAAA-MM-DD.json.gz */
export function backupFileName(backup) {
  const day = backup.createdAt.slice(0, 10)
  const who = backup.scope.type === 'client' ? String(backup.scope.slug).replace(/[^a-z0-9_-]+/gi, '-') : 'banco'
  return `sdai-${who}-${day}.json.gz`
}

// ── Restaurar ───────────────────────────────────────────────────────────────

const table = (t) => (t?.columns && Array.isArray(t.rows) ? t.rows.map((r) => Object.fromEntries(t.columns.map((k, i) => [k, r[i]]))) : [])

/**
 * Restaura (junta) um backup no banco. Tudo numa transação: se algo falhar, nada muda.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {object} backup resultado de decodeBackup
 * @param {{ client?: string, logs?: boolean, devices?: boolean }} opts
 *   client: restaurar só neste cliente (o backup precisa ser dele); sem ele, todos os clientes do backup.
 */
export function restoreBackup(db, backup, { client: slug, ...sections } = {}) {
  const want = normalizeSections(sections)
  const t0 = performance.now()
  const target = slug ? getClient(db, slug) : null
  if (slug && !target) throw new BackupError(404, 'not-found', `Cliente "${slug}" não existe`)

  let clients = backup.clients
  if (target) {
    clients = clients.filter((c) => c.slug === target.slug)
    if (!clients.length) {
      const names = backup.clients.map((c) => c.name).join(', ') || 'nenhum cliente'
      throw new BackupError(409, 'other-client', `Este backup não tem dados de ${target.name} (contém: ${names}). Nada foi restaurado.`)
    }
  }

  const report = {
    sections: want,
    backup: { createdAt: backup.createdAt, scope: backup.scope, ...backupSummary(backup) },
    clientsCreated: 0,
    sitesCreated: 0,
    importsCreated: 0,
    inserted: 0,
    duplicates: 0,
    completed: 0,
    devices: { skipped: want.devices, reason: want.devices ? 'O cadastro de dispositivos ainda não está disponível: a seção foi ignorada.' : null },
    clients: [],
    ms: 0,
  }

  if (want.logs && !backup.sections?.logs) report.warnings = ['O backup foi gerado sem a opção Logs: não há eventos para restaurar.']

  transaction(db, () => {
    const q = {
      client: db.prepare('SELECT * FROM clients WHERE slug = ?'),
      newClient: db.prepare('INSERT INTO clients (slug, name, sort) VALUES (?, ?, (SELECT COALESCE(MAX(sort), -1) + 1 FROM clients))'),
      fillInfo: db.prepare("UPDATE clients SET info = ? WHERE id = ? AND (info IS NULL OR info = '{}')"),
      fillLogo: db.prepare('UPDATE clients SET logo = ?, logo_type = ?, updated_at = ? WHERE id = ? AND logo_type IS NULL'),
      siteBySource: db.prepare('SELECT s.*, c.slug, c.name AS client_name FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.source = ?'),
      siteByName: db.prepare('SELECT * FROM sites WHERE client_id = ? AND source IS NULL AND name = ?'),
      newSite: db.prepare('INSERT INTO sites (client_id, name, source, created_at) VALUES (?, ?, ?, ?)'),
      importSame: db.prepare('SELECT id FROM imports WHERE site_id = ? AND file_sha1 = ? AND imported_at = ?'),
      newImport: db.prepare(
        `INSERT INTO imports (site_id, file_name, file_sha1, imported_at, meta, parsed, inserted, duplicates, completed, seq_offset, first_ts, last_ts, warnings)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      event: db.prepare('SELECT type FROM events WHERE site_id = ? AND uid = ?'),
      newEvent: db.prepare(
        `INSERT INTO events (site_id, uid, ckey, vol, seq, ts, node, descr, type, state, detail, raw, import_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      complete: db.prepare("UPDATE events SET type = ?, state = ?, detail = ?, raw = ? WHERE site_id = ? AND uid = ? AND type = ''"),
    }

    for (const bc of clients) {
      if (typeof bc.slug !== 'string' || !bc.slug) throw new BackupError(422, 'invalid-backup', 'Backup com cliente sem identificação (slug)')
      const line = { slug: bc.slug, name: bc.name, created: false, sitesCreated: 0, inserted: 0, duplicates: 0, completed: 0 }
      report.clients.push(line)
      if (!want.logs) continue

      let c = target ?? q.client.get(bc.slug)
      if (!c) {
        q.newClient.run(bc.slug, bc.name || bc.slug)
        c = q.client.get(bc.slug)
        line.created = true
        report.clientsCreated++
      }
      // cadastro: só completa o que está vazio
      if (typeof bc.info === 'string' && bc.info !== '{}') q.fillInfo.run(bc.info, c.id)
      if (bc.logo && bc.logoType) q.fillLogo.run(Buffer.from(bc.logo, 'base64'), bc.logoType, new Date().toISOString(), c.id)

      for (const bs of bc.sites ?? []) {
        // mesma regra da importação de logs: um painel pertence a um único cliente
        let site = bs.source ? q.siteBySource.get(bs.source) : q.siteByName.get(c.id, bs.name)
        if (site && bs.source && site.client_id !== c.id) {
          throw new BackupError(409, 'other-client', `O painel ${bs.source} já pertence a ${site.client_name} no banco. Nada foi restaurado.`)
        }
        if (!site) {
          const id = Number(q.newSite.run(c.id, bs.name, bs.source ?? null, bs.createdAt || new Date().toISOString()).lastInsertRowid)
          site = { id }
          line.sitesCreated++
          report.sitesCreated++
        }

        const importIds = new Map()
        for (const i of table(bs.imports)) {
          const same = q.importSame.get(site.id, i.file_sha1, i.imported_at)
          if (same) importIds.set(i.id, same.id)
          else {
            const r = q.newImport.run(site.id, i.file_name, i.file_sha1, i.imported_at, i.meta, i.parsed, i.inserted, i.duplicates, i.completed, i.seq_offset ?? 0, i.first_ts, i.last_ts, i.warnings ?? '[]')
            importIds.set(i.id, Number(r.lastInsertRowid))
            report.importsCreated++
          }
        }

        for (const e of table(bs.events)) {
          const have = q.event.get(site.id, e.uid)
          if (!have) {
            const importId = importIds.get(e.import_id)
            if (importId === undefined) throw new BackupError(422, 'invalid-backup', 'Backup inconsistente: evento sem a importação de origem')
            q.newEvent.run(site.id, e.uid, e.ckey, e.vol, e.seq, e.ts, e.node, e.descr, e.type ?? '', e.state ?? '', e.detail ?? '', e.raw, importId)
            line.inserted++
          } else if (have.type === '' && e.type) {
            q.complete.run(e.type, e.state ?? '', e.detail ?? '', e.raw, site.id, e.uid)
            line.completed++
          } else line.duplicates++
        }
      }
      report.inserted += line.inserted
      report.duplicates += line.duplicates
      report.completed += line.completed
    }
  })

  report.ms = Math.round(performance.now() - t0)
  return report
}
