const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

// API datetimes may come without a timezone (SQLite); they are UTC.
export function parseDate(value) {
    if (value instanceof Date) return value
    const s = String(value)
    return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`)
}

export function relativeTime(value) {
    const date = parseDate(value)
    const seconds = Math.round((date.getTime() - Date.now()) / 1000)
    const abs = Math.abs(seconds)
    if (abs < 45) return 'just now'
    if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute')
    if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour')
    if (abs < 86400 * 7) return rtf.format(Math.round(seconds / 86400), 'day')
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: abs > 86400 * 300 ? 'numeric' : undefined })
}
