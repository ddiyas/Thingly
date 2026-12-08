import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Plus, Search } from 'lucide-react'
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
    const results = useMemo(() => {
        if (!q) return notes.slice(0, 8)
        return notes
            .map((n) => ({ n, s: score(n.title || 'Untitled', q) }))
            .filter((x) => x.s >= 0)
            .sort((a, b) => a.s - b.s)
            .slice(0, 12)
            .map((x) => x.n)
    }, [notes, q])
    const canCreate = q && defaultNotebookId && !results.some((n) => n.title.toLowerCase() === q)
    const count = results.length + (canCreate ? 1 : 0)

    function close() {
        setQuery('')
        setActive(0)
        onClose()
    }

    async function choose(index) {
        if (index < results.length) {
            navigate(`/n/${results[index].id}`)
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
        <Dialog open={open} onClose={close} className="mt-[14vh] w-[560px] max-w-[92vw] self-start" labelledBy="switcher-label">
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
                    placeholder="Find a note, or type a new title…"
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
                {canCreate && (
                    <li
                        id={`switcher-${results.length}`}
                        role="option"
                        aria-selected={active === results.length}
                        onMouseMove={() => setActive(results.length)}
                        onClick={() => choose(results.length)}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] ${active === results.length ? 'bg-selected' : ''}`}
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
