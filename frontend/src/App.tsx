import { RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Analytics } from '@vercel/analytics/react'
import { Toaster } from '@/components/ui/sonner'
import { FirstRun } from '@/components/FirstRun'
import { router } from './routes'
import { AuthProvider } from './contexts/AuthProvider'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      retry: 1,
      retryDelay: 1000,
    },
  },
})

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <FirstRun onDone={() => router.navigate('/')}>
          <RouterProvider router={router} />
        </FirstRun>
        <Toaster position="bottom-center" richColors />
      </AuthProvider>
      {import.meta.env.VITE_ENABLE_ANALYTICS === 'true' && <Analytics />}
    </QueryClientProvider>
  )
}

export default App
