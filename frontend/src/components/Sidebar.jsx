import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { ChevronRight, FilePlus2, FolderPlus, Lightbulb, Lock, Monitor, Moon, MoreHorizontal, PanelLeftClose, Pencil, Plus, Search, Settings, Sun, Trash2 } from 'lucide-react'
import { useLibrary } from '../state/Library'
import { useToast } from '../state/Toasts'
import { relativeTime } from '../lib/time'
import { ConfirmDialog } from './Dialog'
import { Menu } from './Menu'
import SystemStatus from './SystemStatus'

const isMac = typeof navigator !== 'undefined' && navigator.platform.includes('Mac')
export const MOD = isMac ? '⌘' : 'Ctrl'

function InlineInput({ initial = '', placeholder, onSubmit, onCancel }) {
    const [value, setValue] = useState(initial)
    const submit = () => (value.trim() && value.trim() !== initial ? onSubmit(value.trim()) : onCancel())
    return (
        <input
            autoFocus
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={submit}
            onKeyDown={(e) => {
                if (e.key === 'Enter') submit()
                if (e.key === 'Escape') onCancel()
            }}
            className="w-full rounded-md border border-line bg-surface px-2 py-1 text-[13px] text-ink outline-none placeholder:text-faint focus:border-accent"
        />
    )
}

function NotebookSection({ notebook, notes, open, onToggle, onNewNote }) {
    const { renameNotebook, deleteNotebook } = useLibrary()
    const toast = useToast()
    const navigate = useNavigate()
    const [renaming, setRenaming] = useState(false)
    const [confirming, setConfirming] = useState(false)

    return (
        <li>
            <div className="group flex items-center gap-0.5 rounded-md pr-1 hover:bg-hover">
                {renaming ? (
                    <div className="flex-1 py-0.5 pl-1">
                        <InlineInput
                            initial={notebook.name}
                            onCancel={() => setRenaming(false)}
                            onSubmit={async (name) => {
                                setRenaming(false)
                                await renameNotebook(notebook.id, name).catch(() => toast("Couldn't rename the notebook.", { tone: 'error' }))
                            }}
                        />
                    </div>
                ) : (
                    <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pl-1.5 text-left text-[13px] font-medium text-ink">
                        <ChevronRight size={14} className={`shrink-0 text-faint transition-transform ${open ? 'rotate-90' : ''}`} />
                        <span className="truncate">{notebook.name}</span>
                        {notebook.read_only && <Lock size={11} className="shrink-0 text-faint" aria-label="Read-only" />}
                        <span className="ml-auto pl-2 text-[11px] font-normal tabular-nums text-faint group-hover:hidden">{notebook.note_count || ''}</span>
                    </button>
                )}
                {!renaming && (
                    <div className="hidden items-center group-focus-within:flex group-hover:flex">
                        {!notebook.read_only && (
                            <button type="button" onClick={onNewNote} aria-label={`New note in ${notebook.name}`} className="flex h-6 w-6 items-center justify-center rounded text-faint hover:bg-hover hover:text-ink">
                                <Plus size={14} />
                            </button>
                        )}
                        <Menu
                            label={`${notebook.name} actions`}
                            trigger={<MoreHorizontal size={14} />}
                            align="right"
                            items={[
                                { label: 'Rename', icon: <Pencil size={13} />, onSelect: () => setRenaming(true) },
                                { label: 'Delete notebook', icon: <Trash2 size={13} />, danger: true, onSelect: () => setConfirming(true) },
                            ]}
                        />
                    </div>
                )}
            </div>

            {open && (
                <ul className="mb-1 ml-[13px] border-l border-line pl-1.5">
                    {notes.length === 0 && <li className="px-2 py-1 text-[12px] italic text-faint">No notes yet</li>}
                    {notes.map((note) => (
                        <li key={note.id}>
                            <NavLink
                                to={`/n/${note.id}`}
                                className={({ isActive }) =>
                                    `flex items-baseline gap-2 rounded-md px-2 py-1 text-[13px] ${isActive ? 'bg-selected text-ink' : 'text-muted hover:bg-hover hover:text-ink'}`
                                }
                            >
                                <span className="min-w-0 flex-1 truncate">{note.title || 'Untitled'}</span>
                                <span className="shrink-0 text-[10.5px] text-faint">{relativeTime(note.updated_at)}</span>
                            </NavLink>
                        </li>
                    ))}
                </ul>
            )}

            <ConfirmDialog
                open={confirming}
                onClose={() => setConfirming(false)}
                title={`Delete “${notebook.name}”?`}
                message={`This permanently deletes the notebook and its ${notebook.note_count} note${notebook.note_count === 1 ? '' : 's'}. This can't be undone.`}
                confirmLabel="Delete notebook"
                onConfirm={async () => {
                    try {
                        await deleteNotebook(notebook.id)
                        if (notes.some((n) => window.location.pathname === `/n/${n.id}`)) navigate('/')
                        toast(`Deleted “${notebook.name}”.`)
                    } catch {
                        toast("Couldn't delete the notebook.", { tone: 'error' })
                    }
                }}
            />
        </li>
    )
}

function ThemeToggle({ theme, setTheme }) {
    const next = { system: 'light', light: 'dark', dark: 'system' }
    const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
    return (
        <button
            type="button"
            onClick={() => setTheme(next[theme])}
            title={`Theme: ${theme}`}
            aria-label={`Theme: ${theme}. Switch to ${next[theme]}.`}
            className="flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-ink"
        >
            <Icon size={14} />
        </button>
    )
}

export default function Sidebar({ onSearch, onNewNote, onCollapse, theme, setTheme }) {
    const { notebooks, notes, expanded, toggleExpanded, createNotebook, createNote, insightCount } = useLibrary()
    const toast = useToast()
    const navigate = useNavigate()
    const [addingNotebook, setAddingNotebook] = useState(false)

    async function newNoteIn(notebookId) {
        try {
            const note = await createNote(notebookId)
            navigate(`/n/${note.id}`, { state: { focusTitle: true } })
        } catch {
            toast("Couldn't create the note.", { tone: 'error' })
        }
    }

    return (
        <aside className="flex h-full w-[264px] shrink-0 flex-col border-r border-line bg-sidebar">
            <div className="flex items-center justify-between px-3 pb-2 pt-3">
                <span className="pl-1.5 font-serif text-[17px] font-semibold tracking-tight">Thingly</span>
                <button type="button" onClick={onCollapse} title={`Hide sidebar (${MOD}\\)`} aria-label="Hide sidebar" className="flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-ink">
                    <PanelLeftClose size={15} />
                </button>
            </div>

            <div className="space-y-0.5 px-3 pb-3">
                <button type="button" onClick={onSearch} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-muted hover:bg-hover hover:text-ink">
                    <Search size={14} />
                    <span className="flex-1 text-left">Find a note</span>
                    <kbd>{MOD} K</kbd>
                </button>
                <button type="button" onClick={onNewNote} disabled={!notebooks.length} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-muted hover:bg-hover hover:text-ink disabled:opacity-40">
                    <FilePlus2 size={14} />
                    <span className="flex-1 text-left">New note</span>
                    <kbd>{isMac ? '⌥' : 'Alt'} N</kbd>
                </button>
                <NavLink
                    to="/insights"
                    className={({ isActive }) => `flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] ${isActive ? 'bg-selected text-ink' : 'text-muted hover:bg-hover hover:text-ink'}`}
                >
                    <Lightbulb size={14} />
                    <span className="flex-1 text-left">Insights</span>
                    {insightCount > 0 && (
                        <span className="rounded-full bg-accent px-1.5 py-px text-[10.5px] font-semibold tabular-nums text-paper" aria-label={`${insightCount} new`}>
                            {insightCount}
                        </span>
                    )}
                </NavLink>
            </div>

            <nav className="min-h-0 flex-1 overflow-y-auto px-3" aria-label="Notebooks">
                <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">Notebooks</p>
                <ul className="space-y-0.5">
                    {notebooks.map((nb) => (
                        <NotebookSection
                            key={nb.id}
                            notebook={nb}
                            notes={notes.filter((n) => n.notebook_id === nb.id)}
                            open={expanded.has(nb.id)}
                            onToggle={() => toggleExpanded(nb.id)}
                            onNewNote={() => newNoteIn(nb.id)}
                        />
                    ))}
                </ul>
                <div className="py-1">
                    {addingNotebook ? (
                        <InlineInput
                            placeholder="Notebook name"
                            onCancel={() => setAddingNotebook(false)}
                            onSubmit={async (name) => {
                                setAddingNotebook(false)
                                await createNotebook(name).catch(() => toast("Couldn't create the notebook.", { tone: 'error' }))
                            }}
                        />
                    ) : (
                        <button type="button" onClick={() => setAddingNotebook(true)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-faint hover:bg-hover hover:text-ink">
                            <FolderPlus size={14} />
                            New notebook
                        </button>
                    )}
                </div>
            </nav>

            <div className="flex items-center gap-1 border-t border-line px-3 py-2">
                <div className="flex-1">
                    <SystemStatus />
                </div>
                <ThemeToggle theme={theme} setTheme={setTheme} />
                <NavLink to="/settings" title="Settings" aria-label="Settings" className={({ isActive }) => `flex h-7 w-7 items-center justify-center rounded-md hover:bg-hover hover:text-ink ${isActive ? 'bg-selected text-ink' : 'text-faint'}`}>
                    <Settings size={14} />
                </NavLink>
            </div>
        </aside>
    )
}
