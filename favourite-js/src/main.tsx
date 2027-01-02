import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'
import './i18n'
import { initDatabase } from './core/database'

// Render the app shell immediately so the page appears first.
// Data is initialized and parsed afterwards (pages load their data in useEffect).
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)

// Initialize storage after the first render; every DB call also self-initializes.
setTimeout(() => {
  initDatabase()
    .then(() => console.log('Database initialized successfully'))
    .catch((err) => console.error('Failed to initialize database:', err))
}, 0)
