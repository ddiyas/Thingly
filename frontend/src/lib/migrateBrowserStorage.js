import { api } from './api'

// The first version of Thingly kept everything in localStorage. Copy it into the backend once.
// The old data is left in place (not deleted) so nothing can be lost by a failed import.
const INDEX_KEY = 'thingly:notebooks'
const BLOCKS_PREFIX = 'thingly:editor:'
const DONE_KEY = 'thingly:migrated-to-backend'

let running = null

// Shared promise: callers that overlap (e.g. React's double effects in dev) get the same import.
export function migrateBrowserStorage() {
    running ??= migrate().finally(() => {
        running = null
    })
    return running
}

async function migrate() {
    if (localStorage.getItem(DONE_KEY)) return null
    let index = []
    try {
        index = JSON.parse(localStorage.getItem(INDEX_KEY) || '[]')
    } catch {
        index = []
    }
    if (!Array.isArray(index) || index.length === 0) {
        localStorage.setItem(DONE_KEY, new Date().toISOString())
        return null
    }
    const notebooks = index.map((nb) => {
        let blocks = []
        try {
            blocks = JSON.parse(localStorage.getItem(BLOCKS_PREFIX + nb.id) || '[]')
        } catch {
            blocks = []
        }
        return {
            id: String(nb.id),
            title: String(nb.title ?? 'Untitled'),
            createdAt: Number(nb.createdAt) || null,
            updatedAt: Number(nb.updatedAt) || null,
            blocks: Array.isArray(blocks)
                ? blocks.filter((b) => b && (b.type === 'user' || b.type === 'ai')).map((b) => ({ type: b.type, text: String(b.text ?? '') }))
                : [],
        }
    })
    const result = await api.importBrowser(notebooks)
    localStorage.setItem(DONE_KEY, new Date().toISOString())
    return result
}
