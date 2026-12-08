import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { migrateBrowserStorage } from '../lib/migrateBrowserStorage'
import { useToast } from './Toasts'

// Notebooks and note summaries (titles, times), shared by the sidebar, switcher and editor.
const LibraryContext = createContext(null)
const EXPANDED_KEY = 'thingly:expanded-notebooks'

function readExpanded() {
    try {
        return new Set(JSON.parse(localStorage.getItem(EXPANDED_KEY) || '[]'))
    } catch {
        return new Set()
    }
}

const byUpdated = (a, b) => (a.updated_at < b.updated_at ? 1 : -1)

export function LibraryProvider({ children }) {
    const toast = useToast()
    const [notebooks, setNotebooks] = useState([])
    const [notes, setNotes] = useState([])
    const [status, setStatus] = useState('loading') // loading | ready | offline
    const [expanded, setExpanded] = useState(readExpanded)
    const [insightCount, setInsightCount] = useState(0)

    const refreshInsightCount = useCallback(async () => {
        try {
            setInsightCount((await api.insightCount()).new)
        } catch {
            /* backend offline: keep the last count */
        }
    }, [])

    // Insights are found in the background; check for new ones now and then.
    useEffect(() => {
        if (status !== 'ready') return
        refreshInsightCount()
        const id = setInterval(refreshInsightCount, 15000)
        return () => clearInterval(id)
    }, [status, refreshInsightCount])

    const refresh = useCallback(async () => {
        const [nbs, ns] = await Promise.all([api.listNotebooks(), api.listNotes()])
        setNotebooks(nbs)
        setNotes(ns)
        return { notebooks: nbs, notes: ns }
    }, [])

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            try {
                const imported = await migrateBrowserStorage()
                const { notebooks: nbs } = await refresh()
                if (cancelled) return
                setStatus('ready')
                if (imported?.imported) {
                    toast(`Moved ${imported.imported} page${imported.imported === 1 ? '' : 's'} from the old version into “Imported”.`, { timeout: 7000 })
                    if (imported.notebook_id) setExpanded((s) => new Set(s).add(imported.notebook_id))
                } else if (nbs.length && readExpanded().size === 0) {
                    setExpanded(new Set([nbs[0].id]))
                }
            } catch {
                if (!cancelled) setStatus('offline')
            }
        })()
        return () => {
            cancelled = true
        }
    }, [refresh, toast])

    useEffect(() => {
        localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]))
    }, [expanded])

    const toggleExpanded = useCallback((id, force) => {
        setExpanded((current) => {
            const next = new Set(current)
            const open = force ?? !next.has(id)
            if (open) next.add(id)
            else next.delete(id)
            return next
        })
    }, [])

    const createNotebook = useCallback(async (name, purpose) => {
        const nb = await api.createNotebook(name, purpose)
        setNotebooks((list) => [...list, nb])
        setExpanded((s) => new Set(s).add(nb.id))
        return nb
    }, [])

    const renameNotebook = useCallback(async (id, name) => {
        const nb = await api.updateNotebook(id, { name })
        setNotebooks((list) => list.map((x) => (x.id === id ? nb : x)))
    }, [])

    const deleteNotebook = useCallback(async (id) => {
        await api.deleteNotebook(id)
        setNotebooks((list) => list.filter((x) => x.id !== id))
        setNotes((list) => list.filter((n) => n.notebook_id !== id))
    }, [])

    const createNote = useCallback(async (notebookId, title = 'Untitled', body = '') => {
        const note = await api.createNote(notebookId, title, body)
        setNotes((list) => [{ ...note, snippet: '' }, ...list])
        setNotebooks((list) => list.map((nb) => (nb.id === notebookId ? { ...nb, note_count: nb.note_count + 1 } : nb)))
        setExpanded((s) => new Set(s).add(notebookId))
        return note
    }, [])

    const deleteNote = useCallback(async (note) => {
        await api.deleteNote(note.id)
        setNotes((list) => list.filter((n) => n.id !== note.id))
        setNotebooks((list) => list.map((nb) => (nb.id === note.notebook_id ? { ...nb, note_count: nb.note_count - 1 } : nb)))
    }, [])

    // Called by the editor after each save so titles and order stay current everywhere.
    const noteSaved = useCallback((note) => {
        setNotes((list) => {
            const previous = list.find((n) => n.id === note.id)
            if (previous && previous.notebook_id !== note.notebook_id) {
                setNotebooks((nbs) =>
                    nbs.map((nb) =>
                        nb.id === previous.notebook_id
                            ? { ...nb, note_count: nb.note_count - 1 }
                            : nb.id === note.notebook_id
                              ? { ...nb, note_count: nb.note_count + 1 }
                              : nb,
                    ),
                )
            }
            const summary = { id: note.id, notebook_id: note.notebook_id, title: note.title, updated_at: note.updated_at, snippet: previous?.snippet ?? '' }
            return [summary, ...list.filter((n) => n.id !== note.id)].sort(byUpdated)
        })
    }, [])

    const value = useMemo(
        () => ({
            notebooks,
            notes,
            status,
            expanded,
            refresh,
            toggleExpanded,
            createNotebook,
            renameNotebook,
            deleteNotebook,
            createNote,
            deleteNote,
            noteSaved,
            notebookById: (id) => notebooks.find((nb) => nb.id === id) ?? null,
            insightCount,
            refreshInsightCount,
        }),
        [notebooks, notes, status, expanded, refresh, toggleExpanded, createNotebook, renameNotebook, deleteNotebook, createNote, deleteNote, noteSaved, insightCount, refreshInsightCount],
    )

    return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
}

export function useLibrary() {
    return useContext(LibraryContext)
}
