import { Navigate, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Editor from './pages/Editor'

export default function App() {
    return (
        <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/editor/:noteId" element={<Editor />} />
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    )
}
