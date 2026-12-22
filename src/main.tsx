import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import './contest.css'
import './contest-state.css'
import './contest-entry.css'
import './contest-create.css'
import './contest-timing.css'
import './auth.css'

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
