import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api } from '../lib/api'

const SAVE_DELAY_MS = 700

/**
 * Loads one note and autosaves edits.
 * status: loading | saved | dirty | saving | error | conflict | missing
 * Only one save is in flight at a time; edits made meanwhile are sent right after it finishes.
 * Each save names the version it was based on, so a change made in another tab is never overwritten.
 */
export function useNoteDocument(noteId, { onSaved } = {}) {
    const [note, setNote] = useState(null)
    const [status, setStatus] = useState('loading')
    const [conflict, setConflict] = useState(null) // the newer copy from the server
    const [docKey, setDocKey] = useState(0) // bump to remount the editor with new text

    const pending = useRef({}) // unsaved changes: { title?, body_md?, notebook_id? }
    const version = useRef(0)
    const inFlight = useRef(null)
    const timer = useRef(null)
    const onSavedRef = useRef(onSaved)
    onSavedRef.current = onSaved

    const save = useCallback(
        async ({ keepalive = false } = {}) => {
            clearTimeout(timer.current)
            if (inFlight.current || !Object.keys(pending.current).length) return inFlight.current
            const changes = pending.current
            pending.current = {}
            setStatus('saving')
            inFlight.current = (async () => {
                try {
                    const saved = await api.updateNote(noteId, { ...changes, version: version.current }, { keepalive })
                    version.current = saved.version
                    setNote((n) => ({ ...n, ...saved, title: n?.title ?? saved.title, body_md: n?.body_md ?? saved.body_md }))
                    onSavedRef.current?.(saved)
                    setStatus(Object.keys(pending.current).length ? 'dirty' : 'saved')
                } catch (err) {
                    // Put the changes back so nothing typed is lost; newer edits win over older ones.
                    pending.current = { ...changes, ...pending.current }
                    if (err instanceof ApiError && err.status === 409) {
                        setConflict(err.body)
                        setStatus('conflict')
                    } else {
                        setStatus('error')
                        // Retry on its own; the user can also press "Retry".
                        clearTimeout(timer.current)
                        timer.current = setTimeout(() => save(), 4000)
                    }
                } finally {
                    inFlight.current = null
                }
            })()
            await inFlight.current
            if (Object.keys(pending.current).length && !conflictRef.current) save()
        },
        [noteId],
    )
    const conflictRef = useRef(null)
    conflictRef.current = conflict

    const schedule = useCallback(() => {
        setStatus('dirty')
        clearTimeout(timer.current)
        timer.current = setTimeout(() => save(), SAVE_DELAY_MS)
    }, [save])

    // Load
    useEffect(() => {
        let cancelled = false
        setStatus('loading')
        setNote(null)
        setConflict(null)
        pending.current = {}
        api.getNote(noteId)
            .then((n) => {
                if (cancelled) return
                version.current = n.version
                setNote(n)
                setStatus('saved')
            })
            .catch((err) => !cancelled && setStatus(err instanceof ApiError && err.status === 404 ? 'missing' : 'error'))
        return () => {
            cancelled = true
        }
    }, [noteId])

    // Save on leaving the note, and on closing the page.
    useEffect(() => {
        const onUnload = () => save({ keepalive: true })
        const onHide = () => document.visibilityState === 'hidden' && save({ keepalive: true })
        window.addEventListener('beforeunload', onUnload)
        document.addEventListener('visibilitychange', onHide)
        return () => {
            window.removeEventListener('beforeunload', onUnload)
            document.removeEventListener('visibilitychange', onHide)
            save({ keepalive: true })
        }
    }, [save])

    const setField = useCallback(
        (field, value) => {
            pending.current = { ...pending.current, [field]: value }
            setNote((n) => (n ? { ...n, [field]: value } : n))
            if (!conflictRef.current) schedule()
        },
        [schedule],
    )

    const keepMine = useCallback(() => {
        if (!conflict) return
        version.current = conflict.version
        setConflict(null)
        save()
    }, [conflict, save])

    const loadTheirs = useCallback(() => {
        if (!conflict) return
        pending.current = {}
        version.current = conflict.version
        setNote(conflict)
        setConflict(null)
        setStatus('saved')
        setDocKey((k) => k + 1)
    }, [conflict])

    return {
        note,
        status,
        conflict,
        docKey,
        setTitle: (v) => setField('title', v),
        setBody: (v) => setField('body_md', v),
        moveTo: (notebookId) => {
            setField('notebook_id', notebookId)
            return save()
        },
        flush: () => save(),
        retry: () => save(),
        keepMine,
        loadTheirs,
    }
}
