import { useEffect, useId, useRef, useState } from 'react'
import { ArchiveRestore, CircleCheck, Cpu, Download, FileArchive, Loader2, ScrollText, ShieldX, TriangleAlert, UploadCloud, X } from 'lucide-react'
import { btn } from './ui/styles.js'
import { downloadBackup, restoreBackup } from '../lib/api.js'
import { fmtInt, fmtLocal } from '../lib/format.js'

const MODES = [
  { key: 'baixar', label: 'Baixar', Icon: Download },
  { key: 'restaurar', label: 'Restaurar', Icon: ArchiveRestore },
]

const fmtSize = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** Caixa de seleção grande, com descrição e selo opcional. */
function SectionOption({ checked, onChange, icon: Icon, title, badge, children, disabled }) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${checked ? 'border-accent/60 bg-accent/5' : 'border-line hover:bg-surface-2'} ${disabled ? 'pointer-events-none opacity-50' : ''}`}
    >
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-4 shrink-0 accent-[var(--accent)]" />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <Icon size={15} className="text-ink-2" aria-hidden="true" />
          {title}
          {badge && <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted">{badge}</span>}
        </span>
        <span className="mt-0.5 block text-[13px] text-muted">{children}</span>
      </span>
    </label>
  )
}

function RestoreReport({ report }) {
  const created = [
    report.clientsCreated && `${fmtInt(report.clientsCreated)} cliente(s)`,
    report.sitesCreated && `${fmtInt(report.sitesCreated)} site(s)`,
    report.importsCreated && `${fmtInt(report.importsCreated)} importação(ões) no histórico`,
  ].filter(Boolean)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <CircleCheck size={22} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
        <div>
          <p className="font-semibold">Restauração concluída</p>
          <p className="text-[13px] text-muted">
            Backup de {report.backup.scope.type === 'client' ? report.backup.scope.name : 'banco inteiro'} · gerado em {fmtLocal(report.backup.createdAt)}
          </p>
        </div>
      </div>
      {report.sections.logs && (
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ['Novos', report.inserted, 'gravados agora'],
            ['Já existiam', report.duplicates, 'ignorados'],
            ['Completados', report.completed, 'estavam cortados'],
          ].map(([label, value, hint]) => (
            <div key={label} className="rounded-lg border border-line px-2 py-2.5">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="tnum text-xl font-semibold">{fmtInt(value)}</dd>
              <dd className="text-[11px] text-muted">{hint}</dd>
            </div>
          ))}
        </dl>
      )}
      {created.length > 0 && <p className="text-[13px] text-ink-2">Cadastrados agora: {created.join(', ')}.</p>}
      {(report.warnings?.length > 0 || report.devices.skipped) && (
        <ul className="flex flex-col gap-1.5 rounded-lg tint-info p-3 text-[13px]">
          {report.warnings?.map((w) => (
            <li key={w}>{w}</li>
          ))}
          {report.devices.skipped && <li>{report.devices.reason}</li>}
        </ul>
      )}
    </div>
  )
}

/**
 * Backup do banco inteiro (sem `client`) ou de um cliente.
 *  - Baixar: gera o arquivo .json.gz a partir do que está no sistema.
 *  - Restaurar: envia um backup para o sistema; junta com o banco, nunca apaga.
 * Nas duas direções o usuário escolhe as seções: Logs e Dispositivos.
 */
export default function BackupDialog({ client, mode: initialMode = 'baixar', onModeChange, onClose, onRestored }) {
  const [mode, setMode] = useState(initialMode === 'restaurar' ? 'restaurar' : 'baixar')
  const [logs, setLogs] = useState(true)
  const [devices, setDevices] = useState(true)
  const [phase, setPhase] = useState('pick') // pick | working | done | error
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [file, setFile] = useState(null)
  const [over, setOver] = useState(false)
  const inputRef = useRef(null)
  const dialogRef = useRef(null)
  const titleId = useId()
  const busy = phase === 'working'
  const scope = client ? client.name : 'banco inteiro'
  const none = !logs && !devices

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

  const reset = () => {
    setPhase('pick')
    setResult(null)
    setError(null)
    setFile(null)
  }
  const switchMode = (m) => {
    if (busy || m === mode) return
    setMode(m)
    reset()
    onModeChange?.(m)
  }

  const run = async (fn) => {
    setPhase('working')
    setError(null)
    try {
      setResult(await fn())
      setPhase('done')
    } catch (err) {
      setError(err)
      setPhase('error')
    }
  }

  const doDownload = () => run(() => downloadBackup({ slug: client?.slug, logs, devices }))
  const doRestore = (f) => {
    if (!f) return
    setFile(f)
    run(async () => {
      const r = await restoreBackup({ slug: client?.slug, file: f, logs, devices })
      onRestored?.(r)
      return r
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="animate-fade-in max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 shadow-2xl outline-none sm:max-w-lg sm:rounded-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-base font-semibold">
              Backup · {scope}
            </h2>
            <p className="text-[13px] text-muted">{client ? `Só os dados de ${client.name}.` : 'Todos os clientes cadastrados no banco.'}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-surface-2 disabled:opacity-40">
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div role="tablist" aria-label="Direção do backup" className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1">
          {MODES.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              disabled={busy}
              onClick={() => switchMode(key)}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium ${mode === key ? 'bg-surface text-ink shadow-sm' : 'text-ink-2 hover:text-ink'}`}
            >
              <Icon size={14} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        <p className="mb-3 text-[13px] text-ink-2">
          {mode === 'baixar'
            ? 'Gera um arquivo .json.gz com o que está no sistema agora. Guarde-o fora do computador (nuvem da empresa, disco externo).'
            : 'Envia um backup para o sistema. Ele é juntado ao banco: nada é apagado e o que já existe é ignorado.'}
        </p>

        <fieldset disabled={busy || phase === 'done'} className="mb-4 flex flex-col gap-2">
          <legend className="mb-2 text-xs font-medium text-muted">{mode === 'baixar' ? 'O que incluir no arquivo' : 'O que restaurar do arquivo'}</legend>
          <SectionOption checked={logs} onChange={setLogs} icon={ScrollText} title="Logs">
            Sites (painéis), histórico de importações e todos os eventos do TSW.
          </SectionOption>
          <SectionOption checked={devices} onChange={setDevices} icon={Cpu} title="Dispositivos" badge="Em breve">
            Cadastro de dispositivos. Ainda não disponível no sistema: a seção já vai no arquivo, vazia, e é ignorada na restauração.
          </SectionOption>
          {none && <p className="text-[13px] text-[var(--t-device)]">Escolha pelo menos uma opção.</p>}
        </fieldset>

        {phase === 'working' && (
          <div role="status" aria-live="polite" className="py-6 text-center">
            <Loader2 size={30} className="mx-auto mb-2 animate-spin text-accent" aria-hidden="true" />
            <p className="font-semibold">{mode === 'baixar' ? 'Gerando o backup…' : `Restaurando ${file?.name}…`}</p>
            <p className="mt-1 text-[13px] text-muted">{mode === 'baixar' ? 'Lendo o banco e compactando o arquivo' : 'Comparando com o banco e gravando só o que é novo'}</p>
          </div>
        )}

        {phase === 'error' && error && (
          <div role="alert" className="mb-4 flex items-start gap-3 rounded-lg tint-fire p-3 text-[13px]">
            <ShieldX size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error.message}</span>
          </div>
        )}

        {mode === 'baixar' && phase !== 'working' && (
          <>
            {phase === 'done' && result && (
              <div role="status" className="mb-4 flex items-start gap-3 rounded-lg border border-line p-3 text-[13px]">
                <CircleCheck size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">{result.fileName}</strong> baixado ({fmtSize(result.size)}). Confira a pasta de downloads do navegador.
                </span>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {phase === 'done' ? (
                <>
                  <button type="button" onClick={reset} className={btn.secondary}>
                    Gerar outro
                  </button>
                  <button type="button" onClick={onClose} className={btn.primary}>
                    Concluir
                  </button>
                </>
              ) : (
                <button type="button" onClick={doDownload} disabled={none} className={btn.primary}>
                  <Download size={15} aria-hidden="true" /> Baixar backup
                </button>
              )}
            </div>
          </>
        )}

        {mode === 'restaurar' && phase !== 'working' && (
          <>
            {phase === 'done' && result ? (
              <>
                <RestoreReport report={result} />
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={reset} className={btn.secondary}>
                    Restaurar outro
                  </button>
                  <button type="button" onClick={onClose} className={btn.primary}>
                    Concluir
                  </button>
                </div>
              </>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setOver(true)
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setOver(false)
                  if (!none) doRestore(e.dataTransfer.files?.[0])
                }}
                className={`rounded-xl border-2 border-dashed px-4 py-7 text-center ${over ? 'border-accent bg-accent/10' : 'border-line'} ${none ? 'opacity-50' : ''}`}
              >
                <UploadCloud size={28} className="mx-auto mb-2 text-accent" aria-hidden="true" />
                <p className="text-sm">
                  Arraste o arquivo de backup (<strong>.json.gz</strong>) gerado pelo SDAI
                </p>
                {client && (
                  <p className="mt-1 flex items-center justify-center gap-1 text-xs text-muted">
                    <TriangleAlert size={12} aria-hidden="true" /> Precisa conter dados de {client.name}
                  </p>
                )}
                <button type="button" disabled={none} onClick={() => inputRef.current?.click()} className={`${btn.primary} mt-4`}>
                  <FileArchive size={15} aria-hidden="true" /> Escolher arquivo
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".gz,.json,application/gzip,application/json"
                  className="sr-only"
                  aria-label="Arquivo de backup do SDAI"
                  onChange={(e) => {
                    doRestore(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
