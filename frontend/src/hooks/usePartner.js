import { useCallback, useEffect, useRef, useState } from 'react'
import { api, askPartner } from '../lib/api'

/** Margin notes for one note, plus asking the thinking partner for a new one. */
export function usePartner(noteId, { beforeAsk } = {}) {
    const [items, setItems] = useState([])
    const [streaming, setStreaming] = useState(null) // { anchor, text } while a reply arrives
    const [error, setError] = useState(null)
    const abort = useRef(null)

    useEffect(() => {
        let cancelled = false
        setItems([])
        setError(null)
        setStreaming(null)
        api.margin(noteId).then((m) => !cancelled && setItems(m)).catch(() => {})
        return () => {
            cancelled = true
            abort.current?.abort()
        }
    }, [noteId])

    const ask = useCallback(
        async (anchor) => {
            if (abort.current) return // one question at a time
            setError(null)
            setStreaming({ anchor, text: '' })
            const controller = new AbortController()
            abort.current = controller
            try {
                await beforeAsk?.() // make sure the latest text is saved before the model reads it
                const margin = await askPartner(noteId, anchor, (text) => setStreaming({ anchor, text }), controller.signal)
                setItems((list) => [...list, margin])
            } catch (err) {
                if (err?.name !== 'AbortError') setError(err instanceof Error ? err.message : String(err))
            } finally {
                abort.current = null
                setStreaming(null)
            }
        },
        [noteId, beforeAsk],
    )

    const remove = useCallback(async (id) => {
        setItems((list) => list.filter((m) => m.id !== id))
        await api.deleteMargin(id).catch(() => {})
    }, [])

    return { items, streaming, error, ask, remove, dismissError: () => setError(null) }
}
