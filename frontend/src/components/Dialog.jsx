import { useEffect, useRef } from 'react'

// Accessible modal built on <dialog>: Escape closes, focus is trapped by the browser.
export function Dialog({ open, onClose, children, className = '', labelledBy }) {
    const ref = useRef(null)

    useEffect(() => {
        const node = ref.current
        if (!node) return
        if (open && !node.open) node.showModal()
        if (!open && node.open) node.close()
    }, [open])

    return (
        <dialog
            ref={ref}
            aria-labelledby={labelledBy}
            onCancel={(e) => {
                e.preventDefault()
                onClose()
            }}
            onClick={(e) => {
                if (e.target === ref.current) onClose()
            }}
            className={`m-auto rounded-xl bg-raised p-0 text-ink shadow-pop backdrop:bg-black/40 backdrop:backdrop-blur-[1px] ${className}`}
        >
            {open ? children : null}
        </dialog>
    )
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', onConfirm, onClose }) {
    return (
        <Dialog open={open} onClose={onClose} className="w-[400px]" labelledBy="confirm-title">
            <div className="p-5">
                <h2 id="confirm-title" className="text-[15px] font-semibold">{title}</h2>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">{message}</p>
                <div className="mt-5 flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-[13px] text-muted hover:bg-hover hover:text-ink">
                        Cancel
                    </button>
                    <button
                        type="button"
                        autoFocus
                        onClick={() => {
                            onConfirm()
                            onClose()
                        }}
                        className="rounded-md bg-danger px-3 py-1.5 text-[13px] font-medium text-white hover:opacity-90"
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </Dialog>
    )
}
