import { Navigate } from 'react-router-dom'
import { FilePlus2 } from 'lucide-react'
import Welcome from '../components/Welcome'
import { useLibrary } from '../state/Library'

// "/" opens the most recent note, or guides a first-time user.
export default function Home({ onNewNote }) {
    const { notebooks, notes } = useLibrary()
    if (!notebooks.length) return <Welcome />
    if (notes.length) return <Navigate to={`/n/${notes[0].id}`} replace />
    return (
        <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="font-serif text-[24px]">Your notebooks are ready.</p>
            <p className="mt-2 text-[13px] text-muted">Start with whatever's on your mind.</p>
            <button type="button" onClick={onNewNote} className="mt-6 flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-[13px] font-medium text-paper hover:opacity-90">
                <FilePlus2 size={14} /> Write your first note
            </button>
        </div>
    )
}
