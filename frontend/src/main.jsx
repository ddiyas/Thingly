import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { LibraryProvider } from './state/Library'
import { ToastProvider } from './state/Toasts'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <BrowserRouter>
            <ToastProvider>
                <LibraryProvider>
                    <App />
                </LibraryProvider>
            </ToastProvider>
        </BrowserRouter>
    </React.StrictMode>,
)
