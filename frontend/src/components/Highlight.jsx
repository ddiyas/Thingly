// Wrap occurrences of the query's words in <mark>.
export default function Highlight({ text, query }) {
    const words = (query.match(/\w{2,}/g) ?? []).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    if (!words.length) return text
    const re = new RegExp(`(${words.join('|')}\\w*)`, 'gi')
    return text.split(re).map((part, i) =>
        i % 2 ? (
            <mark key={i} className="rounded-sm bg-accent-soft px-0.5 text-ink">
                {part}
            </mark>
        ) : (
            part
        ),
    )
}
