import { useNavigate } from 'react-router-dom'
import NoteCard from '../components/NoteCard'
import SystemStatus from '../components/SystemStatus'
import { useNotes } from '../hooks/useNotes'

export default function Home() {
    const navigate = useNavigate()
    const { notebooks, createNotebook, renameNotebook, deleteNotebook } = useNotes()

    function handleCreateNotebook() {
        const notebook = createNotebook()
        navigate(`/editor/${notebook.id}`)
    }

    return (
        <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(56,65,82,0.6),_transparent_30%),linear-gradient(180deg,#0f1115_0%,#0b0d11_100%)] px-6 py-10 text-slate-100">
            <div className="mx-auto flex max-w-6xl flex-col gap-8">
                <header className="flex flex-col gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <p className="text-xs uppercase tracking-[0.35em] text-slate-400">Thingly</p>
                        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-white">Notebooks</h1>
                    </div>

                    <div className="flex items-center gap-3">
                    <SystemStatus />
                    <button
                        type="button"
                        onClick={handleCreateNotebook}
                        className="inline-flex items-center justify-center rounded-full border border-white/10 bg-white/8 px-4 py-2 text-sm font-medium text-white transition hover:border-white/20 hover:bg-white/12"
                    >
                        New notebook
                    </button>
                    </div>
                </header>

                {notebooks.length === 0 ? (
                    <section className="rounded-3xl border border-dashed border-white/10 bg-white/5 px-6 py-14 text-center text-slate-400">
                        <p className="text-lg font-medium text-slate-200">No notebooks yet</p>
                        <p className="mt-2 text-sm">Create one to start a fresh page.</p>
                    </section>
                ) : (
                    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {notebooks.map((notebook) => (
                            <NoteCard
                                key={notebook.id}
                                notebook={notebook}
                                onOpen={() => navigate(`/editor/${notebook.id}`)}
                                onRename={(title) => renameNotebook(notebook.id, title)}
                                onDelete={() => deleteNotebook(notebook.id)}
                            />
                        ))}
                    </section>
                )}
            </div>
        </main>
    )
}
