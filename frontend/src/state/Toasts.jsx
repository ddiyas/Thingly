import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { X } from 'lucide-react'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([])
    const nextId = useRef(1)

    const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])

    const toast = useCallback(
        (message, { tone = 'info', timeout = 4000 } = {}) => {
            const id = nextId.current++
            setToasts((t) => [...t.slice(-3), { id, message, tone }])
            if (timeout) setTimeout(() => dismiss(id), timeout)
        },
        [dismiss],
    )

    return (
        <ToastContext.Provider value={toast}>
            {children}
            <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2" role="status" aria-live="polite">
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className={`animate-in pointer-events-auto flex items-center gap-3 rounded-lg bg-raised px-3.5 py-2 text-[13px] shadow-pop ${t.tone === 'error' ? 'text-danger' : 'text-ink'}`}
                    >
                        <span>{t.message}</span>
                        <button type="button" onClick={() => dismiss(t.id)} className="text-faint hover:text-ink" aria-label="Dismiss">
                            <X size={14} />
                        </button>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    )
}

export function useToast() {
    return useContext(ToastContext)
}
