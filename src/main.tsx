import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './styles.css'
import './walnut.css'
import { App } from './App'

// Legt die App fürs Offline-Öffnen aufs Gerät und holt neue Versionen von selbst.
registerSW({ immediate: true })

// Bittet den Browser, die Daten dieser App nicht von sich aus zu löschen.
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
