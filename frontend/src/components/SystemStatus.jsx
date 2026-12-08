import { useEffect, useState } from 'react'
import { api } from '../lib/api'

// Compact readiness indicator: backend, database, Ollama and both models.
export default function SystemStatus() {
    const [health, setHealth] = useState(null)
    const [error, setError] = useState(null)
    const [open, setOpen] = useState(false)

    async function refresh() {
        try {
            setHealth(await api.health())
            setError(null)
        } catch (e) {
            setHealth(null)
            setError(e instanceof Error ? e.message : String(e))
        }
    }

    useEffect(() => {
        refresh()
        const id = setInterval(refresh, 30000)
        return () => clearInterval(id)
    }, [])

    const pull = (m) => `missing — run: ollama pull ${m}`
    const checks = error
        ? [{ label: 'Backend', ok: false, detail: 'not reachable — is uvicorn running on port 8000?' }]
        : health
          ? [
                { label: 'Database', ok: health.database.ok, detail: health.database.ok ? 'connected' : health.database.error },
                { label: 'Ollama', ok: health.llm.ok, detail: health.llm.ok ? 'running' : 'not running — start it with: ollama serve' },
                ...(health.llm.ok
                    ? [
                          { label: 'Writing model', ok: health.llm.chat_model_installed, detail: health.llm.chat_model_installed ? health.llm.chat_model : pull(health.llm.chat_model) },
                          { label: 'Search model', ok: health.llm.embed_model_installed, detail: health.llm.embed_model_installed ? health.llm.embed_model : pull(health.llm.embed_model) },
                      ]
                    : []),
            ]
          : []

    const loading = !health && !error
    const allOk = !loading && checks.every((c) => c.ok)
    const dot = loading ? 'bg-faint' : allOk ? 'bg-ok' : 'bg-warn'

    return (
        <div className="relative">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-muted hover:bg-hover hover:text-ink"
            >
                <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                {loading ? 'Checking…' : allOk ? 'Ready' : 'Setup needed'}
            </button>
            {open && (
                <div className="animate-in absolute bottom-9 left-0 z-30 w-80 rounded-lg bg-raised p-3 shadow-pop">
                    <ul className="space-y-2 text-[12.5px]">
                        {checks.map((c) => (
                            <li key={c.label} className="flex gap-2">
                                <span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${c.ok ? 'bg-ok' : 'bg-danger'}`} />
                                <span>
                                    <span className="text-ink">{c.label}</span> <span className="text-muted">{c.detail}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                    <button type="button" onClick={refresh} className="mt-3 text-[12px] text-muted underline-offset-2 hover:text-ink hover:underline">
                        Check again
                    </button>
                </div>
            )}
        </div>
    )
}
