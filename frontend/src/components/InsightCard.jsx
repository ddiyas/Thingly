import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Clock, ThumbsDown, Undo2 } from 'lucide-react'
import { relativeTime } from '../lib/time'

export const KIND_LABEL = {
    connection: 'Connection',
    tension: 'Tension',
    shared_question: 'Shared question',
    builds_on: 'Builds on',
}

function Side({ side }) {
    return (
        <div className="min-w-0 flex-1 rounded-lg bg-hover px-3.5 py-3">
            <Link to={`/n/${side.note.id}`} className="group flex items-baseline gap-1.5 text-[12.5px]">
                <span className="shrink-0 text-faint">{side.notebook_name}</span>
                <span className="text-faint">/</span>
                <span className="truncate font-medium text-ink group-hover:underline group-hover:underline-offset-2">{side.note.title}</span>
            </Link>
            <p className="mt-2 font-serif text-[14.5px] italic leading-relaxed text-muted">“{side.quote}”</p>
        </div>
    )
}

/** One suggested connection. compact = side-panel version (stacked, fewer actions). */
export default function InsightCard({ insight, onDecide, compact = false, currentNoteId }) {
    const [rejecting, setRejecting] = useState(false)
    const [reason, setReason] = useState('')
    const decided = insight.status !== 'new'
    const other = currentNoteId ? (insight.a.note.id === currentNoteId ? insight.b : insight.a) : null

    return (
        <article className="animate-in rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.08em]">
                <span className="text-accent">{KIND_LABEL[insight.kind] ?? insight.kind}</span>
                {!compact && <span className="font-normal normal-case tracking-normal text-faint">· {relativeTime(insight.created_at)}</span>}
                {decided && (
                    <span className="ml-auto rounded-full bg-hover px-2 py-0.5 font-normal normal-case tracking-normal text-muted">
                        {insight.status === 'accepted' ? 'Kept' : insight.status === 'dismissed' ? 'Not now' : 'Not useful'}
                    </span>
                )}
            </div>
            <h3 className={`mt-1.5 font-serif font-semibold leading-snug text-ink ${compact ? 'text-[16px]' : 'text-[19px]'}`}>{insight.title}</h3>

            {compact && other ? (
                <div className="mt-3">
                    <Side side={other} />
                </div>
            ) : (
                <div className={`mt-3 flex gap-2.5 ${compact ? 'flex-col' : 'flex-col sm:flex-row'}`}>
                    <Side side={insight.a} />
                    <Side side={insight.b} />
                </div>
            )}

            <p className="mt-3 text-[13.5px] leading-relaxed text-ink">{insight.explanation}</p>
            {insight.question && (
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                    <span className="font-medium text-ink">Worth asking: </span>
                    {insight.question}
                </p>
            )}

            {onDecide && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    {!decided ? (
                        rejecting ? (
                            <form
                                className="flex w-full gap-2"
                                onSubmit={(e) => {
                                    e.preventDefault()
                                    onDecide(insight, 'reject', reason)
                                }}
                            >
                                <input
                                    autoFocus
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    placeholder="What's off about it? (optional — helps tune it)"
                                    className="min-w-0 flex-1 rounded-md border border-line bg-paper px-2.5 py-1.5 text-[13px] outline-none placeholder:text-faint focus:border-accent"
                                />
                                <button type="submit" className="rounded-md bg-ink px-3 py-1.5 text-[12.5px] font-medium text-paper hover:opacity-90">
                                    Mark not useful
                                </button>
                                <button type="button" onClick={() => setRejecting(false)} className="rounded-md px-2 py-1.5 text-[12.5px] text-muted hover:bg-hover">
                                    Cancel
                                </button>
                            </form>
                        ) : (
                            <>
                                <button type="button" onClick={() => onDecide(insight, 'accept')} className="flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-[12.5px] font-medium text-paper hover:opacity-90">
                                    <Check size={13} /> Keep
                                </button>
                                <button type="button" onClick={() => onDecide(insight, 'dismiss')} className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] text-muted hover:bg-hover hover:text-ink">
                                    <Clock size={13} /> Not now
                                </button>
                                <button type="button" onClick={() => setRejecting(true)} className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] text-muted hover:bg-hover hover:text-ink">
                                    <ThumbsDown size={13} /> Not useful
                                </button>
                            </>
                        )
                    ) : (
                        <button type="button" onClick={() => onDecide(insight, 'reopen')} className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] text-muted hover:bg-hover hover:text-ink">
                            <Undo2 size={12} /> Undo
                        </button>
                    )}
                    {!compact && !decided && (
                        <span className="ml-auto text-[11px] text-faint" title={`${insight.model} · ${insight.prompt_version}`}>
                            {Math.round(insight.confidence * 100)}% sure
                        </span>
                    )}
                </div>
            )}
        </article>
    )
}
