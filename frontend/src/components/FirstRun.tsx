import type { ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { api } from '@/lib/api'
import { Setup } from '@/pages/Setup'

const isGuestOnly = import.meta.env.VITE_GUEST_ONLY === 'true'
const setupKey = ['setup']

/** While there is no organization, every address shows the first screen. */
export function FirstRun({ onDone, children }: { onDone: () => void; children: ReactNode }) {
  const queryClient = useQueryClient()
  const { isAuthenticated, isLoading: isCheckingSignIn } = useAuth()
  // Somebody who is signed in has an organization, so nothing waits for this then.
  const isNeeded = !isGuestOnly && !isCheckingSignIn && !isAuthenticated
  const { data, isLoading } = useQuery({
    queryKey: setupKey,
    queryFn: () => api.get<{ isOpen: boolean }>('/setup/'),
    enabled: isNeeded,
    staleTime: Infinity,
    retry: false,
  })

  if (isNeeded && isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (data?.isOpen) {
    return (
      <Setup
        onDone={() => {
          queryClient.setQueryData(setupKey, { isOpen: false })
          onDone()
        }}
      />
    )
  }
  return children
}
