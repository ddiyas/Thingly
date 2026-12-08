import { useState } from 'react'
import { Check } from 'lucide-react'
import { api } from '../lib/api'
import { useLibrary } from '../state/Library'
import { useToast } from '../state/Toasts'

const SUGGESTED = [
    { name: 'Personal', purpose: 'Observations, experiences, thoughts about yourself' },
    { name: 'Research', purpose: 'Ideas, experiments and hypotheses' },
    { name: 'Ideas', purpose: 'Random thoughts, startup concepts, open questions' },
    { name: 'Academics', purpose: 'Concepts from courses and how they connect' },
]

// First run: no notebooks yet.
export default function Welcome() {
    const { createNotebook, refresh } = useLibrary()
    const toast = useToast()
    const [picked, setPicked] = useState(new Set(['Personal', 'Research', 'Ideas']))
    const [busy, setBusy] = useState(false)

    async function start() {
        setBusy(true)
        try {
            for (const s of SUGGESTED.filter((s) => picked.has(s.name))) {
                await createNotebook(s.name, s.purpose)
            }
        } catch {
            toast("Couldn't create notebooks.", { tone: 'error' })
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="flex h-full items-center justify-center px-6">
            <div className="animate-in w-full max-w-[460px]">
                <h1 className="font-serif text-[32px] font-semibold leading-tight tracking-tight">A place to think things through.</h1>
                <p className="mt-3 text-[14px] leading-relaxed text-muted">
                    Thingly keeps your notes on this computer. Write in separate notebooks; link ideas across them with <span className="font-mono text-[12.5px] text-ink">[[</span>; ask your thinking partner when you're stuck.
                </p>
                <p className="mb-2 mt-8 text-[12px] font-medium text-muted">Start with a few notebooks — you can rename them anytime.</p>
                <ul className="space-y-1.5">
                    {SUGGESTED.map((s) => {
                        const on = picked.has(s.name)
                        return (
                            <li key={s.name}>
                                <button
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() =>
                                        setPicked((p) => {
                                            const next = new Set(p)
                                            if (on) next.delete(s.name)
                                            else next.add(s.name)
                                            return next
                                        })
                                    }
                                    className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition ${on ? 'border-accent bg-accent-soft' : 'border-line hover:bg-hover'}`}
                                >
                                    <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? 'border-accent bg-accent text-paper' : 'border-faint'}`}>
                                        {on && <Check size={11} strokeWidth={3} />}
                                    </span>
                                    <span>
                                        <span className="block text-[14px] font-medium text-ink">{s.name}</span>
                                        <span className="block text-[12.5px] text-muted">{s.purpose}</span>
                                    </span>
                                </button>
                            </li>
                        )
                    })}
                </ul>
                <button
                    type="button"
                    onClick={start}
                    disabled={busy || picked.size === 0}
                    className="mt-6 w-full rounded-lg bg-ink py-2.5 text-[14px] font-medium text-paper hover:opacity-90 disabled:opacity-40"
                >
                    {busy ? 'Creating…' : `Create ${picked.size} notebook${picked.size === 1 ? '' : 's'}`}
                </button>
                <p className="mt-5 text-center text-[13px] text-muted">
                    Just looking around?{' '}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                            setBusy(true)
                            try {
                                await api.loadDemo()
                                await refresh()
                            } catch {
                                toast("Couldn't load the demo.", { tone: 'error' })
                            } finally {
                                setBusy(false)
                            }
                        }}
                        className="text-ink underline underline-offset-2 hover:text-accent"
                    >
                        Explore with demo notebooks
                    </button>
                </p>
            </div>
        </div>
    )
}
