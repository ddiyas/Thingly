import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Lightbulb, RefreshCw } from 'lucide-react'
import InsightCard, { KIND_LABEL } from '../components/InsightCard'
import { api } from '../lib/api'
import { useLibrary } from '../state/Library'
import { useToast } from '../state/Toasts'

const TABS = [
    { id: 'new', label: 'New' },
    { id: 'accepted', label: 'Kept' },
    { id: 'dismissed,rejected', label: 'Set aside' },
    { id: 'stats', label: 'How it’s doing' },
]

function pct(x) {
    return x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`
}

function StatsTable({ title, rows }) {
    const entries = Object.entries(rows)
    if (!entries.length) return null
    return (
        <section className="mt-6">
            <h3 className="text-[12px] font-medium uppercase tracking-[0.08em] text-faint">{title}</h3>
            <table className="mt-2 w-full text-[13px]">
                <thead>
                    <tr className="text-left text-[12px] text-muted">
                        <th className="py-1.5 font-normal" />
                        <th className="py-1.5 text-right font-normal">New</th>
                        <th className="py-1.5 text-right font-normal">Kept</th>
                        <th className="py-1.5 text-right font-normal">Not now</th>
                        <th className="py-1.5 text-right font-normal">Not useful</th>
                        <th className="py-1.5 text-right font-normal">Kept, of decided</th>
                    </tr>
                </thead>
                <tbody>
                    {entries.map(([key, c]) => (
                        <tr key={key} className="border-t border-line">
                            <td className="py-2 text-ink">{KIND_LABEL[key] ?? key}</td>
                            <td className="py-2 text-right tabular-nums text-muted">{c.new ?? 0}</td>
                            <td className="py-2 text-right tabular-nums text-muted">{c.accepted ?? 0}</td>
                            <td className="py-2 text-right tabular-nums text-muted">{c.dismissed ?? 0}</td>
                            <td className="py-2 text-right tabular-nums text-muted">{c.rejected ?? 0}</td>
                            <td className="py-2 text-right font-medium tabular-nums text-ink">{pct(c.acceptance_rate)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </section>
    )
}

function Stats() {
    const [stats, setStats] = useState(null)
    useEffect(() => {
        api.insightStats().then(setStats).catch(() => setStats(null))
    }, [])
    if (!stats) return <p className="mt-8 text-[13px] text-faint">Loading…</p>
    if (!stats.total) return <p className="mt-8 text-[13px] text-muted">No insights yet, so nothing to measure.</p>
    return (
        <div className="mt-2">
            <p className="text-[13.5px] leading-relaxed text-muted">
                Every suggestion you keep or set aside is recorded with the model and prompt version that made it, so changes to either can be judged by how often their suggestions are worth keeping.
            </p>
            <StatsTable title="By kind" rows={stats.by_kind} />
            <StatsTable title="By model and prompt version" rows={stats.by_version} />
        </div>
    )
}

export default function InsightsPage() {
    const { refreshInsightCount, notes } = useLibrary()
    const toast = useToast()
    const [tab, setTab] = useState('new')
    const [items, setItems] = useState(null)
    const [index, setIndex] = useState(null)
    const [scanning, setScanning] = useState(false)

    const load = useCallback(async () => {
        if (tab === 'stats') return
        try {
            setItems(await api.insights({ status: tab }))
        } catch {
            setItems([])
        }
    }, [tab])

    useEffect(() => {
        setItems(null)
        load()
        api.indexStatus().then(setIndex).catch(() => {})
    }, [load])

    // Pick up insights found in the background while the page is open.
    useEffect(() => {
        if (tab !== 'new') return
        const id = setInterval(load, 10000)
        return () => clearInterval(id)
    }, [tab, load])

    async function decide(insight, action, feedback) {
        setItems((list) => list.filter((i) => i.id !== insight.id))
        try {
            await api.decideInsight(insight.id, action, feedback)
            refreshInsightCount()
            const msg = { accept: 'Kept — it now shows with both notes.', dismiss: 'Set aside for now.', reject: 'Noted. It won’t come back.', reopen: 'Moved back to New.' }
            toast(msg[action])
        } catch {
            toast("Couldn't save that.", { tone: 'error' })
            load()
        }
    }

    async function scan() {
        setScanning(true)
        try {
            await api.runIndex()
            const r = await api.scanInsights()
            await load()
            refreshInsightCount()
            toast(r.found ? `Found ${r.found} new connection${r.found === 1 ? '' : 's'}.` : 'Nothing new this time.')
        } catch {
            toast('The scan failed — is Ollama running?', { tone: 'error' })
        } finally {
            setScanning(false)
            api.indexStatus().then(setIndex).catch(() => {})
        }
    }

    const embeddingsMissing = index && index.passages > 0 && index.embedded_passages === 0

    return (
        <div className="h-full overflow-y-auto">
            <div className="mx-auto max-w-[820px] px-10 pb-16 pt-12">
                <div className="flex items-start justify-between gap-6">
                    <div>
                        <h1 className="font-serif text-[30px] font-semibold tracking-tight">Insights</h1>
                        <p className="mt-1.5 max-w-[520px] text-[13.5px] leading-relaxed text-muted">
                            Possible connections between notes in different notebooks, found while you write. They're suggestions, not facts — keep what's useful.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={scan}
                        disabled={scanning}
                        className="flex shrink-0 items-center gap-2 rounded-md border border-line bg-surface px-3 py-1.5 text-[12.5px] text-ink hover:bg-hover disabled:opacity-60"
                    >
                        <RefreshCw size={13} className={scanning ? 'animate-spin' : ''} />
                        {scanning ? 'Looking…' : 'Look again now'}
                    </button>
                </div>

                <div role="tablist" className="mt-7 flex gap-1 border-b border-line">
                    {TABS.map((t) => (
                        <button
                            key={t.id}
                            role="tab"
                            type="button"
                            aria-selected={tab === t.id}
                            onClick={() => setTab(t.id)}
                            className={`-mb-px border-b-2 px-3 py-2 text-[13px] ${tab === t.id ? 'border-ink font-medium text-ink' : 'border-transparent text-muted hover:text-ink'}`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                {embeddingsMissing && (
                    <p className="mt-5 rounded-lg bg-accent-soft px-4 py-3 text-[13px] leading-relaxed">
                        Insights need the search model, which isn't available right now. Check the status at the bottom of the sidebar, or see <Link to="/settings" className="underline underline-offset-2">Settings</Link>.
                    </p>
                )}

                {tab === 'stats' ? (
                    <Stats />
                ) : items === null ? (
                    <p className="mt-8 text-[13px] text-faint">Loading…</p>
                ) : items.length === 0 ? (
                    <div className="mt-14 text-center">
                        <Lightbulb size={20} className="mx-auto text-faint" />
                        <p className="mx-auto mt-3 max-w-[380px] text-[13.5px] leading-relaxed text-muted">
                            {tab === 'new'
                                ? notes.length < 6
                                    ? 'Insights appear once you have notes in more than one notebook. Keep writing — or load the demo notebooks from Settings to see how it works.'
                                    : 'Nothing new right now. Thingly looks for connections whenever you save a note.'
                                : 'Nothing here yet.'}
                        </p>
                    </div>
                ) : (
                    <div className="mt-6 space-y-4">
                        {items.map((i) => (
                            <InsightCard key={i.id} insight={i} onDecide={decide} />
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
