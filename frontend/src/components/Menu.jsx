import { useEffect, useRef, useState } from 'react'

// Small dropdown menu. items: [{ label, icon, onSelect, danger }]
export function Menu({ trigger, items, align = 'left', label = 'More actions' }) {
    const [open, setOpen] = useState(false)
    const ref = useRef(null)

    useEffect(() => {
        if (!open) return
        const close = (e) => {
            if (!ref.current?.contains(e.target)) setOpen(false)
        }
        const onKey = (e) => e.key === 'Escape' && setOpen(false)
        document.addEventListener('mousedown', close)
        document.addEventListener('keydown', onKey)
        return () => {
            document.removeEventListener('mousedown', close)
            document.removeEventListener('keydown', onKey)
        }
    }, [open])

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={(e) => {
                    e.stopPropagation()
                    setOpen((v) => !v)
                }}
                className="flex h-6 w-6 items-center justify-center rounded text-faint hover:bg-hover hover:text-ink"
            >
                {trigger}
            </button>
            {open && (
                <div role="menu" className={`animate-in absolute top-7 z-30 min-w-[180px] rounded-lg bg-raised p-1 shadow-pop ${align === 'right' ? 'right-0' : 'left-0'}`}>
                    {items.map((item) => (
                        <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                                e.stopPropagation()
                                setOpen(false)
                                item.onSelect()
                            }}
                            className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-hover ${item.danger ? 'text-danger' : 'text-ink'}`}
                        >
                            {item.icon}
                            {item.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
