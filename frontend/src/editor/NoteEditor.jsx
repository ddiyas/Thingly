import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { buildExtensions, currentParagraph } from './extensions'

/**
 * CodeMirror markdown editor. Mount it with key={noteId}: the document is set once on mount,
 * and later changes flow out through onChange.
 */
const NoteEditor = forwardRef(function NoteEditor(
    { initialDoc, readOnly, onChange, onAskPartner, onOpenLink, searchNotes },
    ref,
) {
    const host = useRef(null)
    const view = useRef(null)
    const callbacks = useRef({})
    callbacks.current = { onChange, onAskPartner, onOpenLink, searchNotes }

    useEffect(() => {
        view.current = new EditorView({
            parent: host.current,
            state: EditorState.create({ doc: initialDoc, extensions: buildExtensions({ callbacks, readOnly }) }),
        })
        return () => view.current?.destroy()
        // eslint-disable-next-line react-hooks/exhaustive-deps -- mounted once per note (keyed)
    }, [])

    useImperativeHandle(ref, () => ({
        focus(atEnd = false) {
            const v = view.current
            if (!v) return
            if (atEnd) v.dispatch({ selection: { anchor: v.state.doc.length } })
            v.focus()
        },
        currentParagraph: () => (view.current ? currentParagraph(view.current.state) : ''),
    }))

    return <div ref={host} className="min-h-[50vh]" />
})

export default NoteEditor
