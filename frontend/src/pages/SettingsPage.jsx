import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Check, ExternalLink, RefreshCw } from 'lucide-react'
import { ConfirmDialog } from '../components/Dialog'
import { ApiError, api } from '../lib/api'
import { relativeTime } from '../lib/time'
import { useLibrary } from '../state/Library'
import { useToast } from '../state/Toasts'

function Section({ title, description, children }) {
    return (
        <section className="border-t border-line py-8 first:border-t-0 first:pt-2">
            <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
            {description && <p className="mt-1 max-w-[560px] text-[13px] leading-relaxed text-muted">{description}</p>}
            <div className="mt-4">{children}</div>
        </section>
    )
}

const button = 'rounded-md border border-line bg-surface px-3 py-1.5 text-[12.5px] text-ink hover:bg-hover disabled:opacity-50'
const primary = 'rounded-md bg-ink px-3 py-1.5 text-[12.5px] font-medium text-paper hover:opacity-90 disabled:opacity-50'

function Row({ label, value, ok }) {
    return (
        <div className="flex items-center gap-3 py-1.5 text-[13px]">
            <span className={`h-1.5 w-1.5 rounded-full ${ok === undefined ? 'bg-faint' : ok ? 'bg-ok' : 'bg-danger'}`} />
            <span className="w-44 text-muted">{label}</span>
            <span className="text-ink">{value}</span>
        </div>
    )
}

function AiSection() {
    const [health, setHealth] = useState(null)
    const [index, setIndex] = useState(null)
    const [running, setRunning] = useState(false)
    const toast = useToast()

    const refresh = useCallback(() => {
        api.health().then(setHealth).catch(() => setHealth(null))
        api.indexStatus().then(setIndex).catch(() => setIndex(null))
    }, [])
    useEffect(() => {
        refresh()
        const id = setInterval(refresh, 5000)
        return () => clearInterval(id)
    }, [refresh])

    async function rebuild() {
        setRunning(true)
        try {
            const r = await api.runIndex()
            toast(r.processed ? `Updated ${r.processed} note${r.processed === 1 ? '' : 's'}.` : 'Everything is already up to date.')
        } catch {
            toast('Indexing failed.', { tone: 'error' })
        } finally {
            setRunning(false)
            refresh()
        }
    }

    const llm = health?.llm
    return (
        <Section
            title="Search and AI"
            description="Everything runs on this computer through Ollama. Models are set in backend/.env (THINGLY_CHAT_MODEL, THINGLY_EMBED_MODEL)."
        >
            <Row label="Ollama" ok={llm?.ok} value={llm ? (llm.ok ? 'running' : 'not running — start it with: ollama serve') : '…'} />
            {llm?.ok && (
                <>
                    <Row label="Writing model" ok={llm.chat_model_installed} value={`${llm.chat_model}${llm.chat_model_installed ? '' : ` — run: ollama pull ${llm.chat_model}`}`} />
                    <Row label="Search model" ok={llm.embed_model_installed} value={`${llm.embed_model}${llm.embed_model_installed ? '' : ` — run: ollama pull ${llm.embed_model}`}`} />
                </>
            )}
            {index && (
                <>
                    <Row label="Notes indexed" ok={index.indexed_notes === index.notes} value={`${index.indexed_notes} of ${index.notes}`} />
                    <Row
                        label="Searchable by meaning"
                        ok={index.passages === 0 || index.embedded_passages === index.passages}
                        value={`${index.embedded_passages} of ${index.passages} passages${index.busy ? ' · working…' : ''}`}
                    />
                    {index.last_error && <p className="mt-2 text-[12.5px] text-danger">{index.last_error}</p>}
                </>
            )}
            <button type="button" onClick={rebuild} disabled={running} className={`${button} mt-4 flex items-center gap-2`}>
                <RefreshCw size={13} className={running ? 'animate-spin' : ''} /> {running ? 'Updating…' : 'Update index now'}
            </button>
        </Section>
    )
}

function NotionSection() {
    const { refresh } = useLibrary()
    const toast = useToast()
    const [status, setStatus] = useState(null)
    const [token, setToken] = useState('')
    const [busy, setBusy] = useState(false)
    const [pages, setPages] = useState(null)
    const [filter, setFilter] = useState('')
    const [picked, setPicked] = useState(new Set())

    useEffect(() => {
        api.notionStatus().then(setStatus).catch(() => setStatus({ connected: false }))
    }, [])

    const loadPages = useCallback(async () => {
        setPages(null)
        try {
            setPages(await api.notionPages())
        } catch (e) {
            setPages([])
            toast(e instanceof ApiError ? e.message : "Couldn't load Notion pages.", { tone: 'error' })
        }
    }, [toast])

    useEffect(() => {
        if (status?.connected) loadPages()
    }, [status?.connected, loadPages])

    const shown = useMemo(() => (pages ?? []).filter((p) => p.title.toLowerCase().includes(filter.toLowerCase())), [pages, filter])

    async function connect(e) {
        e.preventDefault()
        setBusy(true)
        try {
            setStatus(await api.notionConnect(token))
            setToken('')
            toast('Connected to Notion.')
        } catch (err) {
            toast(err instanceof ApiError ? err.message : "Couldn't connect.", { tone: 'error' })
        } finally {
            setBusy(false)
        }
    }

    async function run(action) {
        setBusy(true)
        try {
            const r = action === 'import' ? await api.notionImport([...picked]) : await api.notionSync()
            await refresh()
            setStatus(await api.notionStatus())
            setPicked(new Set())
            loadPages()
            const parts = [r.added && `${r.added} added`, r.updated && `${r.updated} updated`, r.unchanged && `${r.unchanged} unchanged`, r.failed.length && `${r.failed.length} failed`].filter(Boolean)
            toast(parts.join(' · ') || 'Nothing to do.', { tone: r.failed.length ? 'error' : 'info' })
        } catch (err) {
            toast(err instanceof ApiError ? err.message : 'Notion import failed.', { tone: 'error' })
        } finally {
            setBusy(false)
        }
    }

    return (
        <Section
            title="Notion"
            description="Bring in the Notion pages you choose, read-only. They're searched and linked like your own notes, but never changed — in Thingly or in Notion."
        >
            {!status ? (
                <p className="text-[13px] text-faint">Loading…</p>
            ) : !status.connected ? (
                <form onSubmit={connect} className="max-w-[560px]">
                    <ol className="mb-4 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-muted">
                        <li>
                            Create an internal integration at{' '}
                            <a href="https://www.notion.so/profile/integrations" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-ink underline underline-offset-2">
                                notion.so/profile/integrations <ExternalLink size={11} />
                            </a>{' '}
                            with read access only.
                        </li>
                        <li>In Notion, open each page you want and add the integration under ••• → Connections.</li>
                        <li>Paste the integration's secret here. It's stored only in your local database.</li>
                    </ol>
                    <div className="flex gap-2">
                        <input
                            type="password"
                            value={token}
                            onChange={(e) => setToken(e.target.value)}
                            placeholder="ntn_… or secret_…"
                            autoComplete="off"
                            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] outline-none placeholder:text-faint focus:border-accent"
                        />
                        <button type="submit" disabled={busy || token.length < 10} className={primary}>
                            {busy ? 'Connecting…' : 'Connect'}
                        </button>
                    </div>
                </form>
            ) : (
                <div>
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        <span className="flex items-center gap-1.5 text-ink">
                            <Check size={14} className="text-ok" /> Connected to {status.workspace}
                        </span>
                        <span className="text-faint">· {status.imported_pages} page{status.imported_pages === 1 ? '' : 's'} imported</span>
                        <span className="ml-auto flex gap-2">
                            {status.imported_pages > 0 && (
                                <button type="button" className={button} disabled={busy} onClick={() => run('sync')}>
                                    Re-sync imported pages
                                </button>
                            )}
                            <button
                                type="button"
                                className={button}
                                onClick={async () => {
                                    setStatus(await api.notionDisconnect())
                                    setPages(null)
                                }}
                            >
                                Disconnect
                            </button>
                        </span>
                    </div>

                    <div className="mt-4 rounded-lg border border-line">
                        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
                            <input
                                value={filter}
                                onChange={(e) => setFilter(e.target.value)}
                                placeholder="Filter pages…"
                                className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
                            />
                            <span className="text-[12px] text-faint">{picked.size} selected</span>
                            <button type="button" disabled={busy || !picked.size} onClick={() => run('import')} className={primary}>
                                {busy ? 'Importing…' : 'Import selected'}
                            </button>
                        </div>
                        <ul className="max-h-[320px] overflow-y-auto p-1">
                            {pages === null && <li className="px-3 py-3 text-[13px] text-faint">Loading pages…</li>}
                            {pages?.length === 0 && (
                                <li className="px-3 py-3 text-[13px] text-muted">No pages are shared with this integration yet. Add it to pages in Notion (••• → Connections), then reload.</li>
                            )}
                            {shown.map((p) => (
                                <li key={p.id}>
                                    <label className="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 text-[13px] hover:bg-hover">
                                        <input
                                            type="checkbox"
                                            checked={picked.has(p.id)}
                                            onChange={() =>
                                                setPicked((s) => {
                                                    const next = new Set(s)
                                                    if (next.has(p.id)) next.delete(p.id)
                                                    else next.add(p.id)
                                                    return next
                                                })
                                            }
                                            className="accent-[var(--accent)]"
                                        />
                                        <span className="min-w-0 flex-1 truncate text-ink">{p.title}</span>
                                        {p.imported && <span className="text-[11px] text-ok">imported</span>}
                                        <span className="w-24 shrink-0 text-right text-[11px] text-faint">{p.last_edited ? relativeTime(p.last_edited) : ''}</span>
                                    </label>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            )}
        </Section>
    )
}

function DemoSection() {
    const { refresh } = useLibrary()
    const toast = useToast()
    const [loaded, setLoaded] = useState(null)
    const [confirm, setConfirm] = useState(false)
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        api.demoStatus().then((s) => setLoaded(s.loaded)).catch(() => {})
    }, [])

    return (
        <Section
            title="Demo notebooks"
            description="21 notes from a student working on AI/ML, across Personal, Research, Ideas and Academics — with connections between notebooks for the insight engine to find. Useful for trying Thingly before your own notes are in."
        >
            {loaded ? (
                <button type="button" className={button} disabled={busy} onClick={() => setConfirm(true)}>
                    Remove demo notebooks
                </button>
            ) : (
                <button
                    type="button"
                    className={primary}
                    disabled={busy || loaded === null}
                    onClick={async () => {
                        setBusy(true)
                        try {
                            await api.loadDemo()
                            await refresh()
                            setLoaded(true)
                            toast('Demo notebooks added. Insights will appear as they’re found.')
                        } catch {
                            toast("Couldn't load the demo.", { tone: 'error' })
                        } finally {
                            setBusy(false)
                        }
                    }}
                >
                    Load demo notebooks
                </button>
            )}
            <ConfirmDialog
                open={confirm}
                onClose={() => setConfirm(false)}
                title="Remove the demo notebooks?"
                message="This deletes the four demo notebooks and everything in them, including notes you added to them."
                confirmLabel="Remove"
                onConfirm={async () => {
                    await api.removeDemo()
                    await refresh()
                    setLoaded(false)
                    toast('Demo notebooks removed.')
                }}
            />
        </Section>
    )
}

function AppearanceSection() {
    const { theme, setTheme } = useOutletContext()
    return (
        <Section title="Appearance">
            <div className="flex gap-1.5">
                {['system', 'light', 'dark'].map((t) => (
                    <button key={t} type="button" onClick={() => setTheme(t)} aria-pressed={theme === t} className={`${theme === t ? primary : button} capitalize`}>
                        {t}
                    </button>
                ))}
            </div>
        </Section>
    )
}

export default function SettingsPage() {
    return (
        <div className="h-full overflow-y-auto">
            <div className="mx-auto max-w-[760px] px-10 pb-16 pt-12">
                <h1 className="mb-6 font-serif text-[30px] font-semibold tracking-tight">Settings</h1>
                <AiSection />
                <NotionSection />
                <DemoSection />
                <AppearanceSection />
            </div>
        </div>
    )
}
