import { useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { PanelLeftOpen } from 'lucide-react'
import QuickSwitcher from '../components/QuickSwitcher'
import Sidebar, { MOD } from '../components/Sidebar'
import { useLibrary } from '../state/Library'
import { useToast } from '../state/Toasts'

function usePersistentState(key, initial) {
    const [value, setValue] = useState(() => {
        const stored = localStorage.getItem(key)
        return stored === null ? initial : JSON.parse(stored)
    })
    useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value])
    return [value, setValue]
}

function Offline({ onRetry }) {
    return (
        <div className="flex h-full items-center justify-center px-6">
            <div className="max-w-[420px]">
                <h1 className="font-serif text-[24px] font-semibold">Can't reach Thingly's backend</h1>
                <p className="mt-2 text-[13.5px] leading-relaxed text-muted">Your notes are stored by the local backend. Start it in a terminal, then try again:</p>
                <pre className="mt-4 rounded-lg bg-sidebar p-3 font-mono text-[12px] text-ink">cd backend{'\n'}uv run uvicorn app.main:app --reload</pre>
                <button type="button" onClick={onRetry} className="mt-5 rounded-lg bg-ink px-4 py-2 text-[13px] font-medium text-paper hover:opacity-90">
                    Try again
                </button>
            </div>
        </div>
    )
}

export default function Workspace() {
    const library = useLibrary()
    const navigate = useNavigate()
    const location = useLocation()
    const toast = useToast()
    const [sidebarOpen, setSidebarOpen] = usePersistentState('thingly:sidebar-open', true)
    const [panelOpen, setPanelOpen] = usePersistentState('thingly:panel-open', true)
    const [panelTab, setPanelTab] = useState('margin')
    const [switcherOpen, setSwitcherOpen] = useState(false)
    const [theme, setTheme] = usePersistentState('thingly:theme', 'system')

    useEffect(() => {
        if (theme === 'system') delete document.documentElement.dataset.theme
        else document.documentElement.dataset.theme = theme
    }, [theme])

    // New notes go into the notebook you're looking at.
    const currentNoteId = location.pathname.startsWith('/n/') ? location.pathname.slice(3) : null
    const currentNotebookId = library.notes.find((n) => n.id === currentNoteId)?.notebook_id ?? library.notebooks.find((nb) => !nb.read_only)?.id

    const newNote = useCallback(async () => {
        if (!currentNotebookId) return
        try {
            const note = await library.createNote(currentNotebookId)
            navigate(`/n/${note.id}`, { state: { focusTitle: true } })
        } catch {
            toast("Couldn't create the note.", { tone: 'error' })
        }
    }, [currentNotebookId, library, navigate, toast])

    useEffect(() => {
        const onKey = (e) => {
            const mod = e.metaKey || e.ctrlKey
            if (mod && e.key.toLowerCase() === 'k') {
                e.preventDefault()
                setSwitcherOpen(true)
            } else if (mod && e.key === '\\') {
                e.preventDefault()
                setSidebarOpen((v) => !v)
            } else if (mod && e.key === '.') {
                e.preventDefault()
                setPanelOpen((v) => !v)
            } else if (e.altKey && e.code === 'KeyN') {
                e.preventDefault()
                newNote()
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [newNote, setPanelOpen, setSidebarOpen])

    if (library.status === 'loading') return <div className="h-full bg-paper" />
    if (library.status === 'offline') return <Offline onRetry={() => window.location.reload()} />

    return (
        <div className="flex h-full overflow-hidden">
            {sidebarOpen ? (
                <Sidebar onSearch={() => setSwitcherOpen(true)} onNewNote={newNote} onCollapse={() => setSidebarOpen(false)} theme={theme} setTheme={setTheme} />
            ) : (
                <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    title={`Show sidebar (${MOD}\\)`}
                    aria-label="Show sidebar"
                    className="absolute left-3 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-ink"
                >
                    <PanelLeftOpen size={15} />
                </button>
            )}
            <div className={`flex min-w-0 flex-1 ${sidebarOpen ? '' : 'pl-10'}`}>
                <div className="min-w-0 flex-1">
                    <Outlet context={{ panelOpen, setPanelOpen, panelTab, setPanelTab, newNote, theme, setTheme }} />
                </div>
            </div>
            <QuickSwitcher open={switcherOpen} onClose={() => setSwitcherOpen(false)} defaultNotebookId={currentNotebookId} />
        </div>
    )
}
