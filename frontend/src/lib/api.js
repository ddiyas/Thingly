// Thin client for the Thingly backend. Every function throws ApiError on a non-2xx response.

export class ApiError extends Error {
    constructor(status, message, body) {
        super(message)
        this.status = status
        this.body = body
    }
}

async function request(method, path, body, options = {}) {
    const response = await fetch(`/api${path}`, {
        method,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        ...options,
    })
    if (response.status === 204) {
        return null
    }
    const data = await response.json().catch(() => null)
    if (!response.ok) {
        const detail = typeof data?.detail === 'string' ? data.detail : `Request failed (${response.status})`
        throw new ApiError(response.status, detail, data)
    }
    return data
}

const qs = (params) => {
    const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    return entries.length ? `?${new URLSearchParams(entries)}` : ''
}

export const api = {
    health: () => request('GET', '/health'),

    listNotebooks: () => request('GET', '/notebooks'),
    createNotebook: (name, purpose = '') => request('POST', '/notebooks', { name, purpose }),
    updateNotebook: (id, changes) => request('PATCH', `/notebooks/${id}`, changes),
    deleteNotebook: (id) => request('DELETE', `/notebooks/${id}`),

    listNotes: (params = {}) => request('GET', `/notes${qs(params)}`),
    createNote: (notebookId, title = 'Untitled', bodyMd = '') =>
        request('POST', '/notes', { notebook_id: notebookId, title, body_md: bodyMd }),
    getNote: (id) => request('GET', `/notes/${id}`),
    // keepalive lets a final save finish while the page is closing.
    updateNote: (id, changes, { keepalive = false } = {}) =>
        request('PATCH', `/notes/${id}`, changes, { keepalive }),
    deleteNote: (id) => request('DELETE', `/notes/${id}`),
    resolveLink: (target, fromNoteId) => request('GET', `/notes/resolve${qs({ target, from_note_id: fromNoteId })}`),
    backlinks: (id) => request('GET', `/notes/${id}/backlinks`),

    margin: (id) => request('GET', `/notes/${id}/margin`),
    deleteMargin: (id) => request('DELETE', `/margin/${id}`),

    importBrowser: (notebooks) => request('POST', '/import/browser', { notebooks }),

    search: (q, limit = 12) => request('GET', `/search${qs({ q, limit })}`),
    indexStatus: () => request('GET', '/index/status'),
    runIndex: () => request('POST', '/index/run'),

    insights: (params = {}) => request('GET', `/insights${qs(params)}`),
    insightCount: () => request('GET', '/insights/count'),
    decideInsight: (id, action, feedback = '') => request('POST', `/insights/${id}/decide`, { action, feedback }),
    insightStats: () => request('GET', '/insights/stats'),
    scanInsights: () => request('POST', '/insights/scan'),

    notionStatus: () => request('GET', '/notion/status'),
    notionConnect: (token) => request('POST', '/notion/connect', { token }),
    notionDisconnect: () => request('DELETE', '/notion/connect'),
    notionPages: (q = '') => request('GET', `/notion/pages${qs({ q })}`),
    notionImport: (pageIds) => request('POST', '/notion/import', { page_ids: pageIds }),
    notionSync: () => request('POST', '/notion/sync'),

    demoStatus: () => request('GET', '/demo'),
    loadDemo: () => request('POST', '/demo/load'),
    removeDemo: () => request('DELETE', '/demo'),
}

/**
 * Ask the thinking partner about a note. Calls onDelta(text) as the reply streams in.
 * Resolves with the saved margin note; rejects with an Error carrying a readable message.
 */
export async function askPartner(noteId, anchorText, onDelta, signal) {
    const response = await fetch(`/api/notes/${noteId}/partner`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anchor_text: anchorText }),
        signal,
    })
    if (!response.ok || !response.body) {
        throw new Error(`The thinking partner is unavailable (${response.status}).`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    for (;;) {
        const { value, done } = await reader.read()
        buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done })
        const lines = buffer.split('\n')
        buffer = done ? '' : lines.pop() ?? ''
        for (const line of lines) {
            if (!line.trim()) continue
            const event = JSON.parse(line)
            if (event.error) throw new Error(event.error)
            if (event.delta) {
                text += event.delta
                onDelta(text)
            }
            if (event.done) return event.margin
        }
        if (done) break
    }
    throw new Error('The reply ended unexpectedly.')
}
