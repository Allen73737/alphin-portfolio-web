import React, { lazy, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import App from "./app/App"
import './styles/index.css'

/* /studio is the control room for the self-building portfolio */
const Studio = lazy(() => import("./app/studio/Studio"))
const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "")
const isStudio = window.location.pathname.replace(/\/$/, "") === `${base}/studio`

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isStudio ? <Suspense fallback={null}><Studio /></Suspense> : <App />}
  </React.StrictMode>,
)
