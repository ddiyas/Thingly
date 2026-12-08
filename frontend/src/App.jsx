import { Navigate, Route, Routes, useOutletContext } from 'react-router-dom'
import Home from './pages/Home'
import InsightsPage from './pages/InsightsPage'
import SettingsPage from './pages/SettingsPage'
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
                <Route path="/insights" element={<InsightsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
            </Route>
            {/* Links from the old version */}
            <Route path="/editor/*" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    )
}
