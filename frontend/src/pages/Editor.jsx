import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useEditor } from '../hooks/useEditor'
import { useNotes } from '../hooks/useNotes'
import { checkOllama } from '../utils/checkOllama'

function AutoGrowTextarea({ block, onChange, onKeyDown, setBlockRef }) {
    const textareaRef = useRef(null)

    useLayoutEffect(() => {
        const node = textareaRef.current

        if (!node) {
            return
        }

        node.style.height = '0px'
        node.style.height = `${node.scrollHeight}px`
    }, [block.text])

    return (
        <textarea
            ref={(node) => {
                textareaRef.current = node
                setBlockRef(block.id, node)
            }}
            value={block.text}
            onChange={onChange}
            onKeyDown={onKeyDown}
            placeholder="Start writing..."
            spellCheck={true}
            rows={1}
            className="w-full resize-none overflow-hidden border-0 bg-transparent px-0 py-0 text-[1.1rem] leading-[1.95] tracking-[0.01em] text-slate-100 outline-none placeholder:text-slate-500 focus:ring-0"
            style={{
                height: 'auto',
                fontFamily: '"Times New Roman", Georgia, serif',
            }}
        />
    )
}

export default function Editor() {
    const navigate = useNavigate()
    const { noteId } = useParams()
    const { getNotebook, touchNotebook } = useNotes()
    const [showOllamaBanner, setShowOllamaBanner] = useState(false)
    const notebook = noteId ? getNotebook(noteId) : null
    const { blocks, updateBlockText, handleBlockKeyDown, setBlockRef, isAILoading } = useEditor(noteId ?? '')

    useEffect(() => {
        if (noteId && !notebook) {
            navigate('/', { replace: true })
        }
    }, [navigate, noteId, notebook])

    useEffect(() => {
        if (noteId) {
            touchNotebook(noteId)
        }
    }, [blocks, noteId, touchNotebook])

    useEffect(() => {
        let isActive = true

        checkOllama().then((isRunning) => {
            if (isActive && !isRunning) {
                setShowOllamaBanner(true)
            }
        })

        return () => {
            isActive = false
        }
    }, [])

    if (!notebook) {
        return null
    }

    return (
        <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(56,65,82,0.35),_transparent_28%),linear-gradient(180deg,#0f1115_0%,#0b0d11_100%)] px-4 py-4 text-slate-100 sm:px-6 sm:py-6">
            <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-5xl flex-col gap-5">
                <div className="flex items-center justify-between gap-4 px-1 sm:px-0">
                    <button
                        type="button"
                        onClick={() => navigate('/')}
                        className="rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-slate-200 transition hover:border-white/20 hover:bg-white/[0.06]"
                    >
                        Back
                    </button>

                    <div className="text-right">
                        <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Notebook</p>
                        <h1 className="mt-1 text-lg font-medium text-white">{notebook.title}</h1>
                        <p className="mt-1 text-xs text-slate-500">Enter for a new line. Shift+Enter inserts AI.</p>
                    </div>
                </div>

                {showOllamaBanner ? (
                    <div className="flex items-start justify-between gap-4 rounded-2xl border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                        <p>Ollama isn't running. Start it with <span className="font-medium">ollama serve</span> in your terminal.</p>
                        <button
                            type="button"
                            onClick={() => setShowOllamaBanner(false)}
                            className="rounded-full px-2 py-0.5 text-lg leading-none text-amber-100/80 transition hover:bg-amber-400/10 hover:text-amber-50"
                            aria-label="Dismiss Ollama warning"
                        >
                            ×
                        </button>
                    </div>
                ) : null}

                <section className="flex-1 px-1 sm:px-0">
                    <div
                        className={`mx-auto flex min-h-[72vh] max-w-3xl flex-col px-2 py-6 transition-opacity duration-200 sm:px-4 sm:py-8 ${isAILoading ? 'opacity-80' : 'opacity-100'}`}
                        style={{ fontFamily: '"Times New Roman", Georgia, serif' }}
                    >
                        {blocks.map((block) => {
                            if (block.type === 'ai') {
                                return (
                                    <div
                                        key={block.id}
                                        className="mt-3 mb-6 border-l border-sky-400/35 pl-4 text-[0.98rem] leading-[1.9] text-sky-100/70 italic"
                                        style={{ fontFamily: '"Times New Roman", Georgia, serif' }}
                                    >
                                        <p className="whitespace-pre-wrap">{block.text}</p>
                                    </div>
                                )
                            }

                            return (
                                <div key={block.id} className="py-1">
                                    <AutoGrowTextarea
                                        block={block}
                                        setBlockRef={setBlockRef}
                                        onChange={(event) => updateBlockText(block.id, event.target.value)}
                                        onKeyDown={(event) => handleBlockKeyDown(block.id, event)}
                                    />
                                </div>
                            )
                        })}

                        {isAILoading ? (
                            <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                                <span className="h-2 w-2 animate-pulse rounded-full bg-slate-400/70" />
                                <span>Thinking…</span>
                            </div>
                        ) : null}
                    </div>
                </section>
            </div>
        </main>
    )
}
