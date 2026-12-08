import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Plus, Search, Sparkles, TextSearch } from 'lucide-react'
import { api } from '../lib/api'
import Highlight from './Highlight'
import { useLibrary } from '../state/Library'
import { useToast } from '../state/Toasts'
import { relativeTime } from '../lib/time'
import { Dialog } from './Dialog'

function score(title, q) {
    const t = title.toLowerCase()
    if (t === q) return 0
    if (t.startsWith(q)) return 1
    if (t.split(/\s+/).some((w) => w.startsWith(q))) return 2
    return t.includes(q) ? 3 : -1
}

export default function QuickSwitcher({ open, onClose, defaultNotebookId }) {
    const { notes, notebookById, createNote } = useLibrary()
    const navigate = useNavigate()
    const toast = useToast()
    const [query, setQuery] = useState('')
    const [active, setActive] = useState(0)

    const q = query.trim().toLowerCase()
    const [contentHits, setContentHits] = useState([])

    // Search inside notes (keywords + meaning) as you type, after a short pause.
    useEffect(() => {
        if (q.length < 2) {
            setContentHits([])
            return
        }
        let cancelled = false
        const t = setTimeout(() => {
            api.search(q, 8)
                .then((hits) => !cancelled && setContentHits(hits))
                .catch(() => !cancelled && setContentHits([]))
        }, 180)
        return () => {
            cancelled = true
            clearTimeout(t)
        }
    }, [q])

    const results = useMemo(() => {
        if (!q) return notes.slice(0, 8)
        return notes
            .map((n) => ({ n, s: score(n.title || 'Untitled', q) }))
            .filter((x) => x.s >= 0)
            .sort((a, b) => a.s - b.s)
            .slice(0, 12)
            .map((x) => x.n)
    }, [notes, q])
    const inside = contentHits.filter((h) => !results.some((n) => n.id === h.note.id)).slice(0, 6)
    const canCreate = q && defaultNotebookId && !results.some((n) => n.title.toLowerCase() === q)
    const createIndex = results.length + inside.length
    const count = createIndex + (canCreate ? 1 : 0)

    function close() {
        setQuery('')
        setActive(0)
        onClose()
    }

    async function choose(index) {
        if (index < results.length) {
            navigate(`/n/${results[index].id}`)
            close()
        } else if (index < createIndex) {
            navigate(`/n/${inside[index - results.length].note.id}`)
            close()
        } else if (canCreate) {
            try {
                const note = await createNote(defaultNotebookId, query.trim())
                navigate(`/n/${note.id}`, { state: { focusBody: true } })
                close()
            } catch {
                toast("Couldn't create the note.", { tone: 'error' })
            }
        }
    }

    return (
        <Dialog open={open} onClose={close} className="mt-[12vh] w-[620px] max-w-[92vw] self-start" labelledBy="switcher-label">
            <label id="switcher-label" className="sr-only" htmlFor="switcher-input">
                Find or create a note
            </label>
            <div className="flex items-center gap-2.5 border-b border-line px-4">
                <Search size={16} className="text-faint" />
                <input
                    id="switcher-input"
                    autoFocus
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value)
                        setActive(0)
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                            e.preventDefault()
                            setActive((i) => Math.min(i + 1, count - 1))
                        } else if (e.key === 'ArrowUp') {
                            e.preventDefault()
                            setActive((i) => Math.max(i - 1, 0))
                        } else if (e.key === 'Enter') {
                            e.preventDefault()
                            choose(active)
                        }
                    }}
                    placeholder="Search notes, or type a new title…"
                    className="h-12 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint"
                    role="combobox"
                    aria-expanded="true"
                    aria-controls="switcher-list"
                    aria-activedescendant={`switcher-${active}`}
                />
            </div>
            <ul id="switcher-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
                {!q && results.length > 0 && <li className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">Recent</li>}
                {results.map((n, i) => (
                    <li
                        key={n.id}
                        id={`switcher-${i}`}
                        role="option"
                        aria-selected={i === active}
                        onMouseMove={() => setActive(i)}
                        onClick={() => choose(i)}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] ${i === active ? 'bg-selected' : ''}`}
                    >
                        <FileText size={14} className="shrink-0 text-faint" />
                        <span className="min-w-0 flex-1 truncate text-ink">{n.title || 'Untitled'}</span>
                        <span className="shrink-0 text-[12px] text-faint">{notebookById(n.notebook_id)?.name}</span>
                        <span className="w-20 shrink-0 text-right text-[11px] text-faint">{relativeTime(n.updated_at)}</span>
                    </li>
                ))}
                {inside.length > 0 && (
                    <li className="px-2.5 pb-1 pt-3 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">Inside your notes</li>
                )}
                {inside.map((h, j) => {
                    const i = results.length + j
                    return (
                        <li
                            key={h.note.id}
                            id={`switcher-${i}`}
                            role="option"
                            aria-selected={i === active}
                            onMouseMove={() => setActive(i)}
                            onClick={() => choose(i)}
                            className={`flex cursor-pointer gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] ${i === active ? 'bg-selected' : ''}`}
                        >
                            {h.keyword ? <TextSearch size={14} className="mt-0.5 shrink-0 text-faint" /> : <Sparkles size={14} className="mt-0.5 shrink-0 text-accent" />}
                            <span className="min-w-0 flex-1">
                                <span className="flex items-baseline gap-2">
                                    <span className="truncate text-ink">{h.note.title}</span>
                                    <span className="shrink-0 text-[12px] text-faint">{h.notebook_name}</span>
                                    {!h.keyword && <span className="shrink-0 text-[11px] text-accent">related in meaning</span>}
                                </span>
                                <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug text-muted">
                                    <Highlight text={h.passage} query={h.keyword ? query : ''} />
                                </span>
                            </span>
                        </li>
                    )
                })}
                {canCreate && (
                    <li
                        id={`switcher-${createIndex}`}
                        role="option"
                        aria-selected={active === createIndex}
                        onMouseMove={() => setActive(createIndex)}
                        onClick={() => choose(createIndex)}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] ${active === createIndex ? 'bg-selected' : ''}`}
                    >
                        <Plus size={14} className="text-accent" />
                        <span className="text-ink">
                            Create “{query.trim()}”
                        </span>
                        <span className="text-[12px] text-faint">in {notebookById(defaultNotebookId)?.name}</span>
                    </li>
                )}
                {count === 0 && <li className="px-3 py-6 text-center text-[13px] text-faint">{notes.length ? 'No matching notes' : 'No notes yet'}</li>}
            </ul>
        </Dialog>
    )
}
