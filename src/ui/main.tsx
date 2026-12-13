import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import { App } from './App.tsx'
import './css/base.css'
import './css/start.css'
import './css/game.css'
import './css/cards.css'
import './css/create.css'
import './css/report.css'
import './css/report-real.css'
import './css/motion.css'

const root = document.getElementById('root')
if (!root) throw new Error('The page has no #root element')
createRoot(root).render(<StrictMode><App /></StrictMode>)
