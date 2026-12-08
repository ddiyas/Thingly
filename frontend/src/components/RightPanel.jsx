import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CornerDownLeft, Lightbulb, Link2, PanelRightClose, Sparkles, X } from 'lucide-react'
import InsightCard from './InsightCard'
import { useLibrary } from '../state/Library'
import { useToast } from '../state/Toasts'
import { api } from '../lib/api'
import { relativeTime } from '../lib/time'
import { MOD } from './Sidebar'

function MarginCard({ item, onRemove }) {
    return (
        <article className="group animate-in border-l-2 border-accent/60 py-0.5 pl-3" style={{ borderColor: 'var(--accent)' }}>
            {item.anchor_text && <p className="mb-1.5 line-clamp-2 text-[12px] italic leading-snug text-faint">“{item.anchor_text}”</p>}
            <p className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-ink">{item.body}</p>
            {item.sources?.length > 0 && (
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-faint">
                    Looked at{' '}
                    {item.sources.map((s, i) => (
                        <span key={s.note_id}>
                            {i > 0 && ', '}
                            <Link to={`/n/${s.note_id}`} className="text-muted underline decoration-line underline-offset-2 hover:text-ink">
                                {s.title}
                            </Link>
                        </span>
                    ))}
                </p>
            )}
            {onRemove && (
                <div className="mt-1 flex items-center gap-2 text-[11px] text-faint">
                    <span>{relativeTime(item.created_at)}</span>
                    <button type="button" onClick={() => onRemove(item.id)} className="opacity-0 hover:text-danger focus:opacity-100 group-hover:opacity-100">
                        Remove
                    </button>
                </div>
            )}
        </article>
    )
}

function MarginTab({ partner, onAsk, readOnly }) {
    const end = useRef(null)
    useEffect(() => {
        end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
    }, [partner.items.length, partner.streaming?.text])

    const empty = !partner.items.length && !partner.streaming
    return (
        <div className="flex h-full flex-col">
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
                {empty && (
                    <div className="pt-6 text-center">
                        <Sparkles size={18} className="mx-auto text-faint" />
                        <p className="mx-auto mt-3 max-w-[230px] text-[13px] leading-relaxed text-muted">
                            Your thinking partner reads the page and leaves a short note in the margin — a question, a tension, a distinction you might be blurring.
                        </p>
                        <p className="mt-3 text-[12px] text-faint">
                            Press <kbd>⇧</kbd> <kbd>↵</kbd> while writing.
                        </p>
                    </div>
                )}
                {partner.items.map((item) => (
                    <MarginCard key={item.id} item={item} onRemove={partner.remove} />
                ))}
                {partner.streaming && (
                    <div aria-live="polite">
                        {partner.streaming.text ? (
                            <MarginCard item={{ anchor_text: partner.streaming.anchor, body: partner.streaming.text }} />
                        ) : (
                            <p className="flex items-center gap-2 pl-3 text-[12px] text-faint">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                                Reading your page…
                            </p>
                        )}
                    </div>
                )}
                {partner.error && (
                    <div className="flex items-start gap-2 rounded-md bg-hover px-3 py-2 text-[12.5px] text-danger">
                        <span className="flex-1">{partner.error}</span>
                        <button type="button" onClick={partner.dismissError} aria-label="Dismiss" className="text-faint hover:text-ink">
                            <X size={13} />
                        </button>
                    </div>
                )}
                <div ref={end} />
            </div>
            {!readOnly && (
                <div className="border-t border-line p-3">
                    <button
                        type="button"
                        onClick={onAsk}
                        disabled={Boolean(partner.streaming)}
                        className="flex w-full items-center justify-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-[13px] text-ink hover:bg-hover disabled:opacity-50"
                    >
                        <Sparkles size={14} className="text-accent" />
                        {partner.streaming ? 'Thinking…' : 'Ask about this page'}
                        <span className="ml-1 flex items-center text-faint">
                            ⇧<CornerDownLeft size={12} />
                        </span>
                    </button>
                </div>
            )}
        </div>
    )
}

function ConnectionsTab({ noteId }) {
    const { refreshInsightCount } = useLibrary()
    const toast = useToast()
    const [items, setItems] = useState(null)
    useEffect(() => {
        let cancelled = false
        setItems(null)
        api.insights({ status: 'new,accepted', note_id: noteId })
            .then((x) => !cancelled && setItems(x))
            .catch(() => !cancelled && setItems([]))
        return () => {
            cancelled = true
        }
    }, [noteId])

    async function decide(insight, action, feedback) {
        try {
            const updated = await api.decideInsight(insight.id, action, feedback)
            setItems((list) => (action === 'accept' || action === 'reopen' ? list.map((i) => (i.id === insight.id ? updated : i)) : list.filter((i) => i.id !== insight.id)))
            refreshInsightCount()
        } catch {
            toast("Couldn't save that.", { tone: 'error' })
        }
    }

    if (items === null) return <p className="px-4 py-4 text-[13px] text-faint">Loading…</p>
    if (!items.length)
        return (
            <div className="px-4 pt-10 text-center">
                <Lightbulb size={18} className="mx-auto text-faint" />
                <p className="mx-auto mt-3 max-w-[240px] text-[13px] leading-relaxed text-muted">
                    No connections to other notebooks yet. Thingly looks for them in the background after you write.
                </p>
            </div>
        )
    return (
        <div className="h-full space-y-3 overflow-y-auto p-3">
            {items.map((i) => (
                <InsightCard key={i.id} insight={i} onDecide={decide} compact currentNoteId={noteId} />
            ))}
        </div>
    )
}

function BacklinksTab({ noteId }) {
    const [items, setItems] = useState(null)
    useEffect(() => {
        let cancelled = false
        setItems(null)
        api.backlinks(noteId).then((b) => !cancelled && setItems(b)).catch(() => !cancelled && setItems([]))
        return () => {
            cancelled = true
        }
    }, [noteId])

    if (items === null) return <p className="px-4 py-4 text-[13px] text-faint">Loading…</p>
    if (!items.length)
        return (
            <div className="px-4 pt-10 text-center">
                <Link2 size={18} className="mx-auto text-faint" />
                <p className="mx-auto mt-3 max-w-[230px] text-[13px] leading-relaxed text-muted">
                    No notes link here yet. Link to this note from anywhere by typing <span className="font-mono text-[12px] text-ink">[[</span> and its title.
                </p>
            </div>
        )
    return (
        <ul className="space-y-1 overflow-y-auto px-2 py-3">
            {items.map((b) => (
                <li key={b.note.id}>
                    <Link to={`/n/${b.note.id}`} className="block rounded-md px-2.5 py-2 hover:bg-hover">
                        <p className="flex items-baseline gap-2 text-[13px] font-medium text-ink">
                            <span className="truncate">{b.note.title}</span>
                            <span className="shrink-0 text-[11px] font-normal text-faint">{b.notebook_name}</span>
                        </p>
                        <p className="mt-1 line-clamp-3 text-[12.5px] leading-snug text-muted">
                            {b.via === 'insight' ? (
                                <span className="flex items-center gap-1.5">
                                    <Lightbulb size={12} className="shrink-0 text-accent" /> Kept insight: {b.context}
                                </span>
                            ) : (
                                b.context
                            )}
                        </p>
                    </Link>
                </li>
            ))}
        </ul>
    )
}

export default function RightPanel({ noteId, tab, setTab, partner, onAsk, onClose, readOnly }) {
    const tabs = [
        { id: 'margin', label: 'Margin' },
        { id: 'connections', label: 'Connections' },
        { id: 'links', label: 'Backlinks' },
    ]
    return (
        <aside className="flex h-full w-[340px] shrink-0 flex-col border-l border-line bg-paper" aria-label="Side panel">
            <div className="flex h-11 items-center gap-1 border-b border-line px-2">
                <div role="tablist" className="flex flex-1 gap-1">
                    {tabs.map((t) => (
                        <button
                            key={t.id}
                            role="tab"
                            type="button"
                            aria-selected={tab === t.id}
                            onClick={() => setTab(t.id)}
                            className={`rounded-md px-2.5 py-1 text-[12.5px] ${tab === t.id ? 'bg-selected font-medium text-ink' : 'text-muted hover:bg-hover hover:text-ink'}`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                <button type="button" onClick={onClose} title={`Hide panel (${MOD}.)`} aria-label="Hide side panel" className="flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-ink">
                    <PanelRightClose size={15} />
                </button>
            </div>
            <div className="min-h-0 flex-1">
                {tab === 'margin' ? (
                    <MarginTab partner={partner} onAsk={onAsk} readOnly={readOnly} />
                ) : tab === 'connections' ? (
                    <ConnectionsTab noteId={noteId} />
                ) : (
                    <BacklinksTab noteId={noteId} />
                )}
            </div>
        </aside>
    )
}
