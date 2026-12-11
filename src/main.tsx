import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { FingerprintProvider } from '@fingerprint/react'
import { useSearchParams } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import './index.css'
import App from './App.tsx'

// Ensure mobile viewport is set
document.addEventListener('DOMContentLoaded', () => {
  const meta = document.querySelector('meta[name="viewport"]')
  if (!meta) {
    const v = document.createElement('meta')
    v.name = 'viewport'
    v.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no'
    document.head.appendChild(v)
  }
})

const fpKey = import.meta.env.VITE_FINGERPRINT_PUBLIC_API_KEY as string | undefined
const fpRegion = (import.meta.env.VITE_FINGERPRINT_REGION as 'us' | 'eu' | 'ap' | undefined) ?? 'ap'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FingerprintProvider apiKey={fpKey} region={fpRegion}>
      <ErrorBoundary>{<App />}</ErrorBoundary>
    </FingerprintProvider>
  </StrictMode>,
)
