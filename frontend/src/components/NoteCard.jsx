import { useEffect, useRef, useState } from 'react'

function formatLastEdited(value) {
    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    }).format(value)
}

export default function NoteCard({ notebook, onOpen, onRename, onDelete }) {
    const [isRenaming, setIsRenaming] = useState(false)
    const [draftTitle, setDraftTitle] = useState(notebook.title)
    const inputRef = useRef(null)

    useEffect(() => {
        setDraftTitle(notebook.title)
    }, [notebook.title])

    useEffect(() => {
        if (isRenaming) {
            inputRef.current?.focus()
            inputRef.current?.select()
        }
    }, [isRenaming])

    function handleSave() {
        setIsRenaming(false)

        if (draftTitle.trim() && draftTitle.trim() !== notebook.title) {
            onRename(draftTitle)
        } else {
            setDraftTitle(notebook.title)
        }
    }

    function handleTitleClick(event) {
        event.stopPropagation()
        setIsRenaming(true)
    }

    return (
        <article
            tabIndex={0}
            onClick={onOpen}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onOpen()
                }
            }}
            className="group flex min-h-48 cursor-pointer flex-col justify-between rounded-3xl border border-white/8 bg-white/[0.04] p-5 text-left shadow-[0_20px_50px_rgba(0,0,0,0.18)] transition hover:-translate-y-0.5 hover:border-white/15 hover:bg-white/[0.06]"
        >
            <div className="space-y-4">
                <button
                    type="button"
                    onClick={handleTitleClick}
                    className="block w-full text-left"
                >
                    {isRenaming ? (
                        <input
                            ref={inputRef}
                            value={draftTitle}
                            onChange={(event) => setDraftTitle(event.target.value)}
                            onBlur={handleSave}
                            onKeyDown={(event) => {
                                event.stopPropagation()
                                if (event.key === 'Enter') {
                                    event.preventDefault()
                                    handleSave()
                                }

                                if (event.key === 'Escape') {
                                    event.preventDefault()
                                    setDraftTitle(notebook.title)
                                    setIsRenaming(false)
                                }
                            }}
                            className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-lg font-medium text-white outline-none ring-0 placeholder:text-slate-500 focus:border-sky-400/40"
                        />
                    ) : (
                        <h2 className="text-lg font-medium tracking-tight text-white transition group-hover:text-slate-50">
                            {notebook.title}
                        </h2>
                    )}
                </button>

                <p className="text-sm text-slate-400">Last edited {formatLastEdited(notebook.updatedAt)}</p>
            </div>

            <div className="mt-8 flex items-center justify-between text-xs uppercase tracking-[0.2em] text-slate-500">
                <span>Notebook</span>
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation()
                        onDelete()
                    }}
                    className="rounded-full border border-white/10 px-3 py-1 text-slate-300 transition hover:border-rose-400/40 hover:text-rose-200"
                >
                    Delete
                </button>
            </div>
        </article>
    )
}