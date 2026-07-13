import { useCallback, useEffect, useState } from 'react'

const STORAGE_KEY = 'thingly:notebooks'

function readStoredNotes() {
    if (typeof window === 'undefined') {
        return []
    }

    try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (!raw) {
            return []
        }

        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

function formatNotebookTitle(date) {
    const timestamp = new Intl.DateTimeFormat('en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)

    return `Untitled ${timestamp}`
}

function sortNotebooks(notebooks) {
    return [...notebooks].sort((left, right) => right.updatedAt - left.updatedAt)
}

export function useNotes() {
    const [notebooks, setNotebooks] = useState(() => sortNotebooks(readStoredNotes()))

    useEffect(() => {
        if (typeof window === 'undefined') {
            return
        }

        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notebooks))
    }, [notebooks])

    const createNotebook = useCallback(() => {
        const now = Date.now()
        const notebook = {
            id: crypto.randomUUID(),
            title: formatNotebookTitle(new Date(now)),
            createdAt: now,
            updatedAt: now,
        }

        setNotebooks((current) => sortNotebooks([notebook, ...current]))
        return notebook
    }, [])

    const renameNotebook = useCallback((id, title) => {
        const trimmedTitle = title.trim()

        if (!trimmedTitle) {
            return
        }

        setNotebooks((current) =>
            sortNotebooks(
                current.map((notebook) =>
                    notebook.id === id
                        ? {
                            ...notebook,
                            title: trimmedTitle,
                            updatedAt: Date.now(),
                        }
                        : notebook,
                ),
            ),
        )
    }, [])

    const deleteNotebook = useCallback((id) => {
        if (typeof window !== 'undefined') {
            window.localStorage.removeItem(`thingly:editor:${id}`)
        }

        setNotebooks((current) => current.filter((notebook) => notebook.id !== id))
    }, [])

    const updateNotebook = useCallback((id, updates) => {
        setNotebooks((current) =>
            sortNotebooks(
                current.map((notebook) =>
                    notebook.id === id
                        ? {
                            ...notebook,
                            ...updates,
                            updatedAt: Date.now(),
                        }
                        : notebook,
                ),
            ),
        )
    }, [])

    const touchNotebook = useCallback((id) => {
        setNotebooks((current) =>
            sortNotebooks(
                current.map((notebook) =>
                    notebook.id === id
                        ? {
                            ...notebook,
                            updatedAt: Date.now(),
                        }
                        : notebook,
                ),
            ),
        )
    }, [])

    const getNotebook = useCallback(
        (id) => notebooks.find((notebook) => notebook.id === id) ?? null,
        [notebooks],
    )

    return {
        notebooks,
        createNotebook,
        renameNotebook,
        deleteNotebook,
        updateNotebook,
        touchNotebook,
        getNotebook,
    }
}