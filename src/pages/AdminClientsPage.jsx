import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { ImagePlus, Loader2, Mail, Pencil, Phone, Plus, ShieldAlert, Trash2, User, X } from 'lucide-react'
import ClientLogo from '../components/ui/ClientLogo.jsx'
import Link from '../components/ui/Link.jsx'
import { ErrorState, PageHeader, Skeleton } from '../components/ui/states.jsx'
import { btn } from '../components/ui/styles.js'
import { useClients } from '../hooks/clients.js'
import { createClient, removeLogo, updateClient, uploadLogo } from '../lib/api.js'
import { fmtInt } from '../lib/format.js'
import { navigate, useLocation } from '../lib/router.js'

const input = 'h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-accent disabled:opacity-60'
const slugify = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

function Field({ label, hint, children }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-ink-2">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-[11px] text-muted">{hint}</p>}
    </div>
  )
}

/** Formulário de cliente (novo ou edição), em diálogo. */
function ClientDialog({ client, onClose, onSaved }) {
  const isNew = !client
  const [name, setName] = useState(client?.name ?? '')
  const [slug, setSlug] = useState(client?.slug ?? '')
  const [slugTouched, setSlugTouched] = useState(false)
  const [contact, setContact] = useState(client?.contact ?? { name: '', email: '', phone: '' })
  const [logoFile, setLogoFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [dropLogo, setDropLogo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const fileRef = useRef(null)
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const opener = document.activeElement
    dialogRef.current?.focus()
    return () => opener?.focus?.()
  }, [])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !busy && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])

  const pickLogo = (f) => {
    if (!f) return
    if (f.size > 1024 * 1024) return setError(new Error('Logo maior que 1 MB: reduza a imagem'))
    setError(null)
    setLogoFile(f)
    setDropLogo(false)
    setPreview(URL.createObjectURL(f))
  }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const data = { name, contact }
      const saved = isNew ? await createClient({ ...data, slug }) : await updateClient(client.slug, data)
      if (logoFile) await uploadLogo(saved.slug, logoFile)
      else if (dropLogo) await removeLogo(saved.slug)
      onSaved(saved.slug)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  const shownLogo = preview ? { ...client, slug: slug || 'novo', name, logoVersion: null } : dropLogo ? { ...client, logoVersion: null } : client ?? { name }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onSubmit={save}
        className="animate-fade-in max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 shadow-2xl outline-none sm:max-w-lg sm:rounded-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-base font-semibold">
              {isNew ? 'Novo cliente' : `Editar · ${client.name}`}
            </h2>
            <p className="text-[13px] text-muted">A logo e os dados aparecem nos dashboards e relatórios.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-surface-2 disabled:opacity-40">
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <fieldset disabled={busy} className="flex flex-col gap-4">
          <div className="flex items-center gap-4 rounded-xl border border-line p-3">
            {preview ? (
              <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-white p-1">
                <img src={preview} alt="Prévia da logo" className="max-h-full max-w-full object-contain" />
              </span>
            ) : (
              <ClientLogo client={shownLogo} size="lg" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <p className="text-xs font-medium text-ink-2">Logo do cliente</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} className={btn.secondary}>
                  <ImagePlus size={15} aria-hidden="true" /> {client?.logoVersion || preview ? 'Trocar' : 'Enviar logo'}
                </button>
                {(preview || (client?.logoVersion && !dropLogo)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoFile(null)
                      setPreview(null)
                      setDropLogo(!!client?.logoVersion)
                    }}
                    className={btn.ghost}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Remover
                  </button>
                )}
              </div>
              <p className="text-[11px] text-muted">PNG, JPG, WEBP ou SVG, até 1 MB. Fundo transparente ou branco fica melhor.</p>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" aria-label="Arquivo da logo" onChange={(e) => pickLogo(e.target.files?.[0])} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nome do cliente">
              {(id) => (
                <input
                  id={id}
                  required
                  value={name}
                  maxLength={80}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (isNew && !slugTouched) setSlug(slugify(e.target.value))
                  }}
                  className={input}
                />
              )}
            </Field>
            <Field label="Identificador" hint={isNew ? 'Vai nos endereços (/analytics/…). Não muda depois.' : 'Não pode ser alterado.'}>
              {(id) => (
                <input
                  id={id}
                  required
                  value={slug}
                  disabled={!isNew}
                  pattern="[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?"
                  title="Letras minúsculas, números e hífen"
                  onChange={(e) => {
                    setSlugTouched(true)
                    setSlug(e.target.value.toLowerCase())
                  }}
                  className={`${input} font-mono`}
                />
              )}
            </Field>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-ink">Contato no cliente</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Nome">{(id) => <input id={id} value={contact.name} maxLength={80} onChange={(e) => setContact({ ...contact, name: e.target.value })} className={input} />}</Field>
              <Field label="E-mail">
                {(id) => <input id={id} type="email" value={contact.email} maxLength={120} onChange={(e) => setContact({ ...contact, email: e.target.value })} className={input} />}
              </Field>
              <Field label="Telefone">
                {(id) => <input id={id} type="tel" value={contact.phone} maxLength={40} onChange={(e) => setContact({ ...contact, phone: e.target.value })} className={input} />}
              </Field>
            </div>
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="mt-4 rounded-lg tint-fire p-3 text-[13px]">
            {error.message}
          </p>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={btn.secondary}>
            Cancelar
          </button>
          <button type="submit" disabled={busy} className={btn.primary}>
            {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            {isNew ? 'Cadastrar cliente' : 'Salvar'}
          </button>
        </div>
      </form>
    </div>
  )
}

/** Administração: cadastro dos clientes (nome, logo e contato). */
export default function AdminClientsPage() {
  const { clients, loading, error, reload } = useClients()
  const { path, query } = useLocation()
  const editing = query.get('editar') // slug, ou "novo"
  const close = useCallback(() => navigate(path, { replace: true }), [path])
  const target = editing && editing !== 'novo' ? clients.find((c) => c.slug === editing) : null

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Clientes"
        subtitle="Cadastro dos clientes: nome, logo e contato. A logo aparece nos dashboards e relatórios."
        actions={
          <button type="button" onClick={() => navigate(`${path}?editar=novo`)} className={btn.primary}>
            <Plus size={15} aria-hidden="true" /> Novo cliente
          </button>
        }
      />

      <p className="flex items-start gap-2 rounded-lg tint-device p-3 text-[13px]">
        <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        Ainda não há login: qualquer pessoa com acesso ao sistema pode editar este cadastro. Mantenha o servidor só na máquina local ou em rede confiável.
      </p>

      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <section className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pl-5 pr-3 font-medium">Cliente</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Contato</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Sites</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Eventos</th>
                  <th scope="col" className="py-2 pr-5"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {loading && !clients.length
                  ? [0, 1, 2].map((i) => (
                      <tr key={i}>
                        <td colSpan={5} className="px-5 py-3">
                          <Skeleton className="h-10" />
                        </td>
                      </tr>
                    ))
                  : clients.map((c) => (
                      <tr key={c.slug} className="hover:bg-surface-2">
                        <td className="py-2.5 pl-5 pr-3">
                          <div className="flex items-center gap-3">
                            <ClientLogo client={c} size="sm" />
                            <div className="min-w-0">
                              <Link to={`/analytics/${c.slug}`} className="block truncate font-semibold hover:underline">
                                {c.name}
                              </Link>
                              <span className="font-mono text-[11px] text-muted">{c.slug}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-ink-2">
                          {c.contact.name || c.contact.email || c.contact.phone ? (
                            <div className="flex flex-col gap-0.5">
                              {c.contact.name && (
                                <span className="inline-flex items-center gap-1">
                                  <User size={12} aria-hidden="true" /> {c.contact.name}
                                </span>
                              )}
                              {c.contact.email && (
                                <a href={`mailto:${c.contact.email}`} className="inline-flex items-center gap-1 hover:underline">
                                  <Mail size={12} aria-hidden="true" /> {c.contact.email}
                                </a>
                              )}
                              {c.contact.phone && (
                                <span className="inline-flex items-center gap-1">
                                  <Phone size={12} aria-hidden="true" /> {c.contact.phone}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className="tnum py-2.5 pr-3 text-right">{c.sites.length}</td>
                        <td className="tnum py-2.5 pr-3 text-right">{fmtInt(c.events)}</td>
                        <td className="py-2.5 pr-5 text-right">
                          <button type="button" onClick={() => navigate(`${path}?editar=${encodeURIComponent(c.slug)}`)} className={btn.ghost}>
                            <Pencil size={13} aria-hidden="true" /> Editar
                          </button>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(editing === 'novo' || target) && (
        <ClientDialog
          key={editing}
          client={target}
          onClose={close}
          onSaved={() => {
            reload()
            close()
          }}
        />
      )}
    </div>
  )
}
