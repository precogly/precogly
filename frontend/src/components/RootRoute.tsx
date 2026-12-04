import { Loader2 } from 'lucide-react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Layout } from '@/components/layout'
import { LandingPage } from '@/components/LandingPage'

const isGuestOnly = import.meta.env.VITE_GUEST_ONLY === 'true'

export function RootRoute() {
  const { isAuthenticated, isLoading, signedOutByUser } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!isAuthenticated) {
    // On any page but the home page, the session is gone (or the user followed a
    // link while signed out): sign in again and come back here. Not after signing
    // out from the menu, or the next person to sign in on this browser would land
    // on the page the previous user left. Guest-only deployments have no login
    // page, so they keep the landing page.
    if (location.pathname !== '/' && !isGuestOnly) {
      if (signedOutByUser) {
        return <Navigate to="/login" replace />
      }
      const back = `${location.pathname}${location.search}`
      return <Navigate to={`/login?redirect=${encodeURIComponent(back)}`} replace />
    }
    return <LandingPage />
  }

  return <Layout />
}
