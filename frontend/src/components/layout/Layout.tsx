import { Outlet, useLocation } from 'react-router-dom'
import { Navbar } from './Navbar'
import { WorkspaceProvider } from '@/contexts/WorkspaceProvider'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { NoMembershipNotice } from '@/features/portfolio/components/NoMembershipNotice'

// Routes that should use full-width layout (no container)
const FULL_WIDTH_ROUTES = ['/diagrams/', '/threat-models/']

export function Layout() {
  const location = useLocation()
  const isFullWidth = FULL_WIDTH_ROUTES.some((route) =>
    location.pathname.includes(route)
  )

  return (
    <WorkspaceProvider>
      <div className="min-h-screen bg-background">
        <Navbar />
        <main className={isFullWidth ? '' : 'container mx-auto py-6 px-4'}>
          <PageContent />
        </main>
      </div>
    </WorkspaceProvider>
  )
}

/** Someone in no OU, with nothing shared either, reaches nothing, so only Settings is worth showing them. */
function PageContent() {
  const { pathname } = useLocation()
  const { access, isLoading } = useWorkspace()

  if (pathname.startsWith('/settings')) return <Outlet />
  if (isLoading) return null
  if (access?.memberships.length === 0 && access.reachableItemCount === 0) return <NoMembershipNotice />
  return <Outlet />
}
