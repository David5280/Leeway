// Entry point: providers, routing and the offline service worker.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { routerBase } from './lib/look'
import './fonts'
import './styles.css'
import './styles/tokens.css'
import './styles/design.css'
import './styles/activity.css'
import './styles/depth.css'
import './styles/figures.css'
import './styles/accounts.css'
import './styles/home.css'
import './styles/owned.css'
import './styles/motion.css'
import './styles/chat.css'
import './styles/goals.css'
import './styles/trips.css'
import './styles/playbook.css'
import './styles/moneyPlan.css'
import './styles/shopping.css'
import './styles/shell.css'
import './styles/subtabs.css'
import './styles/spending.css'
import './styles/categoryGroups.css'
import './styles/ask.css'
import './styles/askMotion.css'
// Last: each tab's colors layer over the cards and labels drawn above.
import './styles/places.css'
// The new look, over all of it, on the pages that wear it.
import './horizon/look.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={routerBase(window.location.pathname)}>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js')
  })
}
