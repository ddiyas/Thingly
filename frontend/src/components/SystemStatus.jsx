import { useEffect, useState } from 'react'
import { getHealth } from '../utils/api'

// Small indicator showing whether the backend, database, Ollama and models are ready.
export default function SystemStatus() {
    const [health, setHealth] = useState(null)
    const [error, setError] = useState(null)
    const [open, setOpen] = useState(false)

    async function refresh() {
        try {
            setHealth(await getHealth())
            setError(null)
        } catch (e) {
            setHealth(null)
            setError(e instanceof Error ? e.message : String(e))
        }
    }

    useEffect(() => {
        refresh()
    }, [])

    const checks = error
        ? [{ label: 'Backend', ok: false, detail: `unreachable — is uvicorn running on port 8000? (${error})` }]
        : health
          ? [
                { label: 'Backend', ok: true, detail: 'running' },
                { label: 'Database', ok: health.database.ok, detail: health.database.ok ? 'connected' : health.database.error },
                { label: 'Ollama', ok: health.llm.ok, detail: health.llm.ok ? 'reachable' : health.llm.error },
                ...(health.llm.ok
                    ? [
                          {
                              label: `Chat model ${health.llm.chat_model}`,
                              ok: health.llm.chat_model_installed,
                              detail: health.llm.chat_model_installed ? 'installed' : `run: ollama pull ${health.llm.chat_model}`,
                          },
                          {
                              label: `Embedding model ${health.llm.embed_model}`,
                              ok: health.llm.embed_model_installed,
                              detail: health.llm.embed_model_installed ? 'installed' : `run: ollama pull ${health.llm.embed_model}`,
                          },
                      ]
                    : []),
            ]
          : []

    const allOk = checks.length > 0 && checks.every((c) => c.ok)
    const summary = !health && !error ? 'Checking…' : allOk ? 'All systems ready' : 'Setup needed'

    return (
        <div className="relative text-sm">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-slate-300 transition hover:border-white/20"
                aria-expanded={open}
            >
                <span className={`h-2 w-2 rounded-full ${!health && !error ? 'bg-slate-500' : allOk ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                {summary}
            </button>

            {open && (
                <div className="absolute right-0 z-10 mt-2 w-96 rounded-2xl border border-white/10 bg-[#13161c] p-4 shadow-xl">
                    <ul className="space-y-2">
                        {checks.map((c) => (
                            <li key={c.label} className="flex gap-2">
                                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${c.ok ? 'bg-emerald-400' : 'bg-red-400'}`} />
                                <span>
                                    <span className="text-slate-200">{c.label}:</span>{' '}
                                    <span className="text-slate-400">{c.detail}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                    <button type="button" onClick={refresh} className="mt-3 text-xs text-slate-400 underline hover:text-slate-200">
                        Recheck
                    </button>
                </div>
            )}
        </div>
    )
}
