import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

// Files shared into the installed app used to land on /?shared=N; they belong
// to the OCR page now. Move there before the first render.
if (window.location.pathname === '/' && new URLSearchParams(window.location.search).has('shared')) {
  window.history.replaceState(window.history.state, '', `/ocr${window.location.search}${window.location.hash}`)
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
