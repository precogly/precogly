/**
 * Layout wrapper for settings pages with navigation sidebar.
 */

import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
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
  { to: '/settings/profile', get label() { return i18n.t('organization:settingsNavItems.settingsProfile') }, icon: User, shownTo: 'everyone' },
  { to: '/settings/organization', get label() { return i18n.t('organization:settingsNavItems.settingsOrganization') }, icon: Building2, shownTo: 'everyone' },
  { to: '/settings/org-units', get label() { return i18n.t('organization:settingsNavItems.settingsOrgUnits') }, icon: Network, shownTo: 'admins' },
  { to: '/settings/portfolio', get label() { return i18n.t('organization:settingsNavItems.settingsPortfolio') }, icon: FolderTree, shownTo: 'admins' },
  { to: '/settings/people', get label() { return i18n.t('organization:settingsNavItems.settingsPeople') }, icon: Users, shownTo: 'managers' },
  { to: '/settings/org-unit-access', get label() { return i18n.t('organization:settingsNavItems.settingsOrgUnitAccess') }, icon: KeyRound, shownTo: 'admins' },
  { to: '/settings/change-history', get label() { return i18n.t('organization:settingsNavItems.settingsChangeHistory') }, icon: History, shownTo: 'admins' },
  { to: '/settings/ai-providers', get label() { return i18n.t('organization:settingsNavItems.settingsAiProviders') }, icon: OwlMark, shownTo: 'admins' },
  { to: '/settings/authorized-apps', get label() { return i18n.t('organization:settingsNavItems.settingsAuthorizedApps') }, icon: Plug, shownTo: 'everyone' },
] as const

export function SettingsLayout() {
  const { t } = useTranslation('organization')
  const { isAdmin, managesPeople, isLoading } = useWorkspace()
  const { pathname } = useLocation()
  const shown = { everyone: true, managers: managesPeople, admins: isAdmin }
  const navItems = SETTINGS_NAV_ITEMS.filter((item) => shown[item.shownTo])
  const isHidden = SETTINGS_NAV_ITEMS.some(
    (item) => !shown[item.shownTo] && pathname.startsWith(item.to)
  )

  const renderPage = () => {
    if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    if (isHidden) return <Navigate to="/settings/profile" replace />
    return <Outlet />
  }

  return (
    <div className="container mx-auto py-8">
      <h1 className="text-2xl font-bold mb-6">{t('settingsLayout.settings')}</h1>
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
