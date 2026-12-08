import { Navigate, Route, Routes, useOutletContext } from 'react-router-dom'
import Home from './pages/Home'
import NotePage from './pages/NotePage'
import Workspace from './pages/Workspace'

function HomeRoute() {
    const { newNote } = useOutletContext()
    return <Home onNewNote={newNote} />
}

export default function App() {
    return (
        <Routes>
            <Route element={<Workspace />}>
                <Route index element={<HomeRoute />} />
                <Route path="/n/:noteId" element={<NotePage />} />
            </Route>
            {/* Links from the old version */}
            <Route path="/editor/*" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    )
}
