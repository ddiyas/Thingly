import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { FolderInput, Lock, MoreHorizontal, PanelRightOpen, Trash2 } from 'lucide-react'
import NoteEditor from '../editor/NoteEditor'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { Menu } from '../components/Menu'
import RightPanel from '../components/RightPanel'
import { MOD } from '../components/Sidebar'
import { useNoteDocument } from '../hooks/useNoteDocument'
import { usePartner } from '../hooks/usePartner'
import { api } from '../lib/api'
import { relativeTime } from '../lib/time'
import { useLibrary } from '../state/Library'
import { useToast } from '../state/Toasts'

function SaveState({ status, onRetry }) {
    const map = {
        loading: ['', ''],
        saved: ['Saved', 'text-faint'],
        dirty: ['Editing…', 'text-faint'],
        saving: ['Saving…', 'text-faint'],
        error: ["Couldn't save — retrying", 'text-danger'],
        conflict: ['Changed elsewhere', 'text-warn'],
    }
    const [label, tone] = map[status] ?? ['', '']
    return (
        <span className={`flex items-center gap-2 text-[12px] ${tone}`} aria-live="polite">
            {label}
            {status === 'error' && (
                <button type="button" onClick={onRetry} className="underline underline-offset-2">
                    Retry now
                </button>
            )}
        </span>
    )
}

function TitleInput({ value, onChange, onEnter, readOnly, autoFocus }) {
    const ref = useRef(null)
    useLayoutEffect(() => {
        const el = ref.current
        if (!el) return
        el.style.height = '0px'
        el.style.height = `${el.scrollHeight}px`
    }, [value])
    useEffect(() => {
        if (autoFocus) ref.current?.select()
    }, [autoFocus])
    return (
        <textarea
            ref={ref}
            rows={1}
            value={value === 'Untitled' && !readOnly ? '' : value}
            placeholder="Untitled"
            readOnly={readOnly}
            aria-label="Title"
            onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.target.selectionStart === e.target.value.length)) {
                    e.preventDefault()
                    onEnter()
                }
            }}
            className="w-full resize-none overflow-hidden bg-transparent font-serif text-[34px] font-semibold leading-[1.2] tracking-tight text-ink outline-none placeholder:text-faint"
        />
    )
}

function MoveDialog({ open, onClose, currentId, onMove }) {
    const { notebooks } = useLibrary()
    return (
        <Dialog open={open} onClose={onClose} className="w-[340px]" labelledBy="move-title">
            <div className="p-2">
                <h2 id="move-title" className="px-2.5 pb-2 pt-2 text-[13px] font-semibold">Move to notebook</h2>
                <ul>
                    {notebooks
                        .filter((nb) => !nb.read_only)
                        .map((nb) => (
                            <li key={nb.id}>
                                <button
                                    type="button"
                                    disabled={nb.id === currentId}
                                    onClick={() => {
                                        onMove(nb.id)
                                        onClose()
                                    }}
                                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-[13px] text-ink hover:bg-hover disabled:text-faint disabled:hover:bg-transparent"
                                >
                                    {nb.name}
                                    {nb.id === currentId && <span className="text-[11px]">current</span>}
                                </button>
                            </li>
                        ))}
                </ul>
            </div>
        </Dialog>
    )
}

export default function NotePage() {
    const { noteId } = useParams()
    const location = useLocation()
    const navigate = useNavigate()
    const toast = useToast()
    const { panelOpen, setPanelOpen, panelTab, setPanelTab } = useOutletContext()
    const { notebookById, noteSaved, deleteNote, notes, createNote } = useLibrary()
    const doc = useNoteDocument(noteId, { onSaved: noteSaved })
    const partner = usePartner(noteId, { beforeAsk: doc.flush })
    const editor = useRef(null)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [moving, setMoving] = useState(false)

    const note = doc.note
    const notebook = note ? notebookById(note.notebook_id) : null
    const readOnly = Boolean(note?.read_only)
    const words = useMemo(() => (note?.body_md.match(/\S+/g) ?? []).length, [note?.body_md])

    // Put the cursor in the body once when a note opens with focusBody (not on every edit).
    const loaded = Boolean(note)
    const focusedFor = useRef(null)
    useEffect(() => {
        if (loaded && location.state?.focusBody && focusedFor.current !== location.key) {
            focusedFor.current = location.key
            editor.current?.focus(true)
        }
    }, [loaded, location.key, location.state])

    function ask(anchor) {
        setPanelOpen(true)
        setPanelTab('margin')
        partner.ask(anchor ?? editor.current?.currentParagraph() ?? '')
    }

    async function openLink(target) {
        try {
            const found = await api.resolveLink(target, noteId)
            navigate(`/n/${found.id}`)
        } catch {
            if (readOnly || !note) return
            // Following a link to a note that doesn't exist yet creates it, in this notebook.
            const title = target.includes('/') && notebook && target.toLowerCase().startsWith(`${notebook.name.toLowerCase()}/`) ? target.slice(notebook.name.length + 1) : target
            const created = await createNote(note.notebook_id, title.trim())
            toast(`Created “${created.title}”.`)
            navigate(`/n/${created.id}`, { state: { focusBody: true } })
        }
    }

    async function searchNotes(query) {
        const q = query.trim().toLowerCase()
        return notes
            .filter((n) => n.id !== noteId && (!q || n.title.toLowerCase().includes(q)))
            .sort((a, b) => Number(!a.title.toLowerCase().startsWith(q)) - Number(!b.title.toLowerCase().startsWith(q)))
            .slice(0, 20)
            .map((n) => ({ title: n.title, notebookName: notebookById(n.notebook_id)?.name ?? '' }))
    }

    if (doc.status === 'missing') {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <p className="font-serif text-[22px]">This note doesn't exist.</p>
                <p className="text-[13px] text-muted">It may have been deleted.</p>
                <Link to="/" className="mt-3 text-[13px] text-accent underline underline-offset-2">
                    Go to your latest note
                </Link>
            </div>
        )
    }

    return (
        <div className="flex h-full min-w-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
                <header className="flex h-11 shrink-0 items-center gap-3 px-4">
                    <nav className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] text-muted" aria-label="Breadcrumb">
                        {notebook && <span className="shrink-0">{notebook.name}</span>}
                        {notebook && <span className="text-faint">/</span>}
                        <span className="truncate text-ink">{note?.title || 'Untitled'}</span>
                        {readOnly && <Lock size={12} className="shrink-0 text-faint" aria-label="Read-only" />}
                    </nav>
                    <SaveState status={doc.status} onRetry={doc.retry} />
                    {note && !readOnly && (
                        <Menu
                            label="Note actions"
                            align="right"
                            trigger={<MoreHorizontal size={15} />}
                            items={[
                                { label: 'Move to…', icon: <FolderInput size={13} />, onSelect: () => setMoving(true) },
                                { label: 'Delete note', icon: <Trash2 size={13} />, danger: true, onSelect: () => setConfirmDelete(true) },
                            ]}
                        />
                    )}
                    {!panelOpen && (
                        <button type="button" onClick={() => setPanelOpen(true)} title={`Show panel (${MOD}.)`} aria-label="Show side panel" className="flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-ink">
                            <PanelRightOpen size={15} />
                        </button>
                    )}
                </header>

                {doc.conflict && (
                    <div className="mx-4 flex items-center gap-3 rounded-lg bg-accent-soft px-4 py-2.5 text-[13px]">
                        <span className="flex-1">This note was changed in another window. Your newest edits haven't been saved.</span>
                        <button type="button" onClick={doc.loadTheirs} className="rounded-md px-2.5 py-1 hover:bg-hover">
                            Load other version
                        </button>
                        <button type="button" onClick={doc.keepMine} className="rounded-md bg-ink px-2.5 py-1 text-paper hover:opacity-90">
                            Keep mine
                        </button>
                    </div>
                )}

                <main className="min-h-0 flex-1 overflow-y-auto">
                    {note ? (
                        <div className="mx-auto w-full max-w-[700px] px-10 pb-10 pt-12">
                            {readOnly && (
                                <p className="mb-6 flex items-center gap-2 rounded-md bg-hover px-3 py-2 text-[12.5px] text-muted">
                                    <Lock size={13} /> This notebook is imported and read-only. Its source stays the original.
                                </p>
                            )}
                            <TitleInput value={note.title} readOnly={readOnly} autoFocus={location.state?.focusTitle} onChange={doc.setTitle} onEnter={() => editor.current?.focus()} />
                            <p className="mb-7 mt-2 text-[12px] text-faint">
                                Edited {relativeTime(note.updated_at)} · {words} word{words === 1 ? '' : 's'}
                            </p>
                            <NoteEditor
                                key={`${noteId}:${doc.docKey}`}
                                ref={editor}
                                initialDoc={note.body_md}
                                readOnly={readOnly}
                                onChange={doc.setBody}
                                onAskPartner={ask}
                                onOpenLink={openLink}
                                searchNotes={searchNotes}
                            />
                        </div>
                    ) : (
                        <div className="mx-auto max-w-[700px] px-10 pt-12" aria-busy="true">
                            <div className="h-9 w-2/3 animate-pulse rounded bg-hover" />
                            <div className="mt-8 space-y-3">
                                <div className="h-4 animate-pulse rounded bg-hover" />
                                <div className="h-4 w-5/6 animate-pulse rounded bg-hover" />
                            </div>
                        </div>
                    )}
                </main>
            </div>

            {panelOpen && note && (
                <RightPanel noteId={noteId} tab={panelTab} setTab={setPanelTab} partner={partner} onAsk={() => ask()} onClose={() => setPanelOpen(false)} readOnly={readOnly} />
            )}

            <ConfirmDialog
                open={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                title={`Delete “${note?.title || 'Untitled'}”?`}
                message="This permanently deletes the note and its margin notes. Links to it from other notes will stay as plain text."
                confirmLabel="Delete note"
                onConfirm={async () => {
                    try {
                        await deleteNote(note)
                        navigate('/', { replace: true })
                        toast('Note deleted.')
                    } catch {
                        toast("Couldn't delete the note.", { tone: 'error' })
                    }
                }}
            />
            <MoveDialog
                open={moving}
                onClose={() => setMoving(false)}
                currentId={note?.notebook_id}
                onMove={async (id) => {
                    await doc.moveTo(id)
                    toast(`Moved to ${notebookById(id)?.name}.`)
                }}
            />
        </div>
    )
}
