import { autocompletion } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { Decoration, EditorView, MatchDecorator, ViewPlugin, keymap, placeholder } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

const WIKILINK_RE = /\[\[([^[\]\n|]+?)(?:\|[^[\]\n]*)?\]\]/g

// --- Look --------------------------------------------------------------------------------------

const proseHighlight = HighlightStyle.define([
    { tag: t.heading1, fontSize: '1.6em', fontWeight: '600', lineHeight: '1.35' },
    { tag: t.heading2, fontSize: '1.3em', fontWeight: '600' },
    { tag: t.heading3, fontSize: '1.12em', fontWeight: '600' },
    { tag: [t.heading4, t.heading5, t.heading6], fontWeight: '600' },
    { tag: t.strong, fontWeight: '650' },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.strikethrough, textDecoration: 'line-through', color: 'var(--muted)' },
    { tag: t.link, color: 'var(--accent)' },
    { tag: t.url, color: 'var(--muted)' },
    { tag: t.monospace, fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace', fontSize: '0.88em', color: 'var(--accent)' },
    { tag: t.quote, color: 'var(--muted)', fontStyle: 'italic' },
    // The markdown punctuation itself (#, *, >, -) recedes so the prose reads cleanly.
    { tag: [t.processingInstruction, t.contentSeparator, t.meta], color: 'var(--faint)' },
    { tag: t.list, color: 'var(--ink)' },
])

const theme = EditorView.theme({
    '&': {
        color: 'var(--ink)',
        backgroundColor: 'transparent',
        fontFamily: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
        fontSize: '18px',
    },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.75', overflow: 'visible' },
    '.cm-content': { padding: '0 0 45vh', caretColor: 'var(--caret)' },
    '.cm-line': { padding: '0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--caret)', borderLeftWidth: '2px' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: 'var(--text-selection) !important',
    },
    '.cm-placeholder': { color: 'var(--faint)', fontStyle: 'italic' },
    '.cm-wikilink': {
        color: 'var(--accent)',
        textDecoration: 'underline',
        textDecorationColor: 'var(--accent-soft)',
        textUnderlineOffset: '3px',
        textDecorationThickness: '2px',
    },
    '.cm-content.mod-held .cm-wikilink': { cursor: 'pointer', textDecorationColor: 'var(--accent)' },
    '.cm-tooltip': {
        border: 'none',
        borderRadius: '10px',
        backgroundColor: 'var(--raised)',
        boxShadow: '0 12px 32px -8px rgba(0,0,0,0.28), 0 0 0 1px var(--line)',
        overflow: 'hidden',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': {
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
        fontSize: '13px',
        maxHeight: '260px',
        padding: '4px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '5px 8px', borderRadius: '6px', color: 'var(--ink)' },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--selected)', color: 'var(--ink)' },
    '.cm-completionDetail': { color: 'var(--faint)', fontStyle: 'normal', marginLeft: '10px' },
    '.cm-completionIcon': { display: 'none' },
})

// --- Wikilinks -----------------------------------------------------------------------------------

const wikilinkDecorator = new MatchDecorator({
    regexp: WIKILINK_RE,
    decoration: (match) =>
        Decoration.mark({
            class: 'cm-wikilink',
            attributes: { 'data-target': match[1].trim(), title: `${navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'}-click to open` },
        }),
})

const wikilinks = ViewPlugin.fromClass(
    class {
        constructor(view) {
            this.decorations = wikilinkDecorator.createDeco(view)
        }
        update(update) {
            this.decorations = wikilinkDecorator.updateDeco(update, this.decorations)
        }
    },
    { decorations: (plugin) => plugin.decorations },
)

function linkClicks(callbacks) {
    const setHeld = (view, held) => view.contentDOM.classList.toggle('mod-held', held)
    return EditorView.domEventHandlers({
        mousedown(event, view) {
            if (!(event.metaKey || event.ctrlKey)) return false
            const link = event.target instanceof Element ? event.target.closest('.cm-wikilink') : null
            if (!link) return false
            event.preventDefault()
            callbacks.current.onOpenLink?.(link.getAttribute('data-target'))
            return true
        },
        keydown(event, view) {
            if (event.key === 'Meta' || event.key === 'Control') setHeld(view, true)
            return false
        },
        keyup(event, view) {
            if (event.key === 'Meta' || event.key === 'Control') setHeld(view, false)
            return false
        },
        blur(_event, view) {
            setHeld(view, false)
            return false
        },
    })
}

function linkCompletions(callbacks) {
    return async (context) => {
        const before = context.matchBefore(/\[\[[^[\]\n|]*$/)
        if (!before) return null
        const query = before.text.slice(2)
        const options = (await callbacks.current.searchNotes?.(query)) ?? []
        const after = context.state.sliceDoc(context.pos, context.pos + 2)
        return {
            from: before.from + 2,
            filter: false,
            options: options.map((o) => ({
                label: o.title,
                detail: o.notebookName,
                apply: (view, _completion, from, to) => {
                    const insert = after === ']]' ? o.title : `${o.title}]]`
                    view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + o.title.length + 2 } })
                },
            })),
        }
    }
}

// --- Thinking partner ----------------------------------------------------------------------------

/** The paragraph around the cursor (lines up to the nearest blank lines), for the margin anchor. */
export function currentParagraph(state) {
    const doc = state.doc
    const line = doc.lineAt(state.selection.main.head)
    let start = line.number
    let end = line.number
    while (start > 1 && doc.line(start - 1).text.trim()) start--
    while (end < doc.lines && doc.line(end + 1).text.trim()) end++
    let text = doc.sliceString(doc.line(start).from, doc.line(end).to).trim()
    if (!text && line.number > 1) {
        // Cursor on an empty line right after a paragraph: use that paragraph.
        let n = line.number - 1
        while (n > 1 && !doc.line(n).text.trim()) n--
        return currentParagraph(state.update({ selection: { anchor: doc.line(n).from } }).state)
    }
    return text.slice(-1200)
}

export function buildExtensions({ callbacks, readOnly }) {
    return [
        history(),
        markdown({ base: markdownLanguage }),
        syntaxHighlighting(proseHighlight),
        theme,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: 'true', 'aria-label': 'Note body' }),
        placeholder('Start writing…  Type [[ to link a note. Shift+Enter to ask your thinking partner.'),
        wikilinks,
        linkClicks(callbacks),
        autocompletion({ override: [linkCompletions(callbacks)], icons: false, activateOnTyping: true }),
        keymap.of([
            {
                key: 'Shift-Enter',
                run: (view) => {
                    callbacks.current.onAskPartner?.(currentParagraph(view.state))
                    return true
                },
            },
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab,
        ]),
        EditorView.editable.of(!readOnly),
        EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange?.(update.state.doc.toString())
        }),
    ]
}
