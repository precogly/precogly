/**
 * Layout wrapper for settings pages with navigation sidebar.
 */

import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Building2,
  FolderTree,
  History,
  KeyRound,
  Loader2,
  Network,
  Plug,
  User,
  Users,
} from 'lucide-react'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { OwlMark } from '@/features/ai/components/OwlMark'
import { cn } from '@/lib/utils'

const SETTINGS_NAV_ITEMS = [
  { to: '/settings/profile', label: 'Profile', icon: User, adminOnly: false },
  { to: '/settings/organization', label: 'Organization', icon: Building2, adminOnly: false },
  { to: '/settings/org-units', label: 'OU tree', icon: Network, adminOnly: true },
  { to: '/settings/portfolio', label: 'Portfolio tree', icon: FolderTree, adminOnly: true },
  { to: '/settings/people', label: 'People and access', icon: Users, adminOnly: true },
  { to: '/settings/org-unit-access', label: 'OU access', icon: KeyRound, adminOnly: true },
  { to: '/settings/change-history', label: 'Change history', icon: History, adminOnly: true },
  { to: '/settings/ai-providers', label: 'AI providers', icon: OwlMark, adminOnly: true },
  { to: '/settings/authorized-apps', label: 'Authorized apps', icon: Plug, adminOnly: false },
]

export function SettingsLayout() {
  const { isAdmin, isLoading } = useWorkspace()
  const { pathname } = useLocation()
  const navItems = SETTINGS_NAV_ITEMS.filter((item) => isAdmin || !item.adminOnly)
  const needsAdmin = SETTINGS_NAV_ITEMS.some(
    (item) => item.adminOnly && pathname.startsWith(item.to)
  )

  const renderPage = () => {
    if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    if (needsAdmin && !isAdmin) return <Navigate to="/settings/profile" replace />
    return <Outlet />
  }

  return (
    <div className="container mx-auto py-8">
      <h1 className="text-2xl font-bold mb-6">Settings</h1>
      <div className="flex gap-8">
        {/* Sidebar navigation */}
        <nav className="w-48 flex-shrink-0">
          <ul className="space-y-1">
            {navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )
                  }
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* Main content area */}
        <div className="flex-1 min-w-0">{renderPage()}</div>
      </div>
    </div>
  )
}
