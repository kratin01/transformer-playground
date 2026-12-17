import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'
import './details.css'
import './walkthrough.css'
import './comparison.css'
import './tasks.css'
import './journey.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)
