import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, User, Settings, LogOut, LayoutGrid, ListChecks } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { ThemeMenu } from '@/components/ThemeMenu'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useUpdateSetupChecklist } from '@/features/organization/api/organizations'
import { errorMessage } from '@/lib/error-message'

const ALL_NAV_ITEMS = [
  { get name() { return i18n.t('common:allNavItems.portfolio') }, href: '/' },
  { get name() { return i18n.t('common:allNavItems.riskRegister') }, href: '/risk-register' },
  { get name() { return i18n.t('common:allNavItems.libraries') }, href: '/libraries' },
]

// Routes where we show minimal navbar (just logo + user menu)
const minimalNavRoutes = [
  /^\/threat-models\/[^/]+(\/[^/]+){0,2}$/, // /threat-models/:id, /:id/:tab and /:id/threat-analysis/:view (but not /threat-models)
  /^\/threat-models\/[^/]+\/diagrams/, // /threat-models/:id/diagrams/:diagramId
]

export function Navbar() {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const updateSetupChecklist = useUpdateSetupChecklist()
  const { access, isAdmin, showsRisks } = useWorkspace()
  const navItems = ALL_NAV_ITEMS.filter((item) => showsRisks || item.href !== '/risk-register')

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const openSetupGuide = () => {
    updateSetupChecklist.mutate(
      { hidden: false },
      { onError: (error) => toast.error(errorMessage(error)) }
    )
    navigate('/')
  }

  // Check if we should show minimal nav
  const isMinimalNav = minimalNavRoutes.some((pattern) =>
    pattern.test(location.pathname)
  )

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background">
      <div className={cn('flex items-center px-4', isMinimalNav ? 'h-11' : 'h-14')}>
        {/* Logo */}
        <Link to="/" className="flex items-center gap-2">
          <img
            src="/precogly-logo.png"
            alt={t('navbar.precogly')}
            className={cn('dark:hidden', isMinimalNav ? 'h-6 w-6' : 'h-8 w-8')}
          />
          <img
            src="/precogly-dark.png"
            alt={t('navbar.precogly')}
            className={cn('hidden dark:block', isMinimalNav ? 'h-6 w-6' : 'h-8 w-8')}
          />
          <span className={cn('font-semibold', isMinimalNav ? 'text-base' : 'text-lg')}>
            {t('navbar.precogly')}
          </span>
        </Link>

        {/* Navigation Links - only show in full mode */}
        {!isMinimalNav && (
          <nav className="flex items-center gap-1 ml-8">
            {navItems.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                className={cn(
                  'px-3 py-2 text-sm font-medium rounded-md transition-colors',
                  'hover:bg-accent hover:text-accent-foreground',
                  location.pathname === item.href ||
                    (item.href === '/' && location.pathname.startsWith('/portfolio/')) ||
                    (item.href === '/libraries' && location.pathname.startsWith('/libraries'))
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground'
                )}
              >
                {item.name}
              </Link>
            ))}
          </nav>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Quick nav dropdown - only in minimal mode */}
        {isMinimalNav && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 px-2 gap-1">
                <LayoutGrid className="h-4 w-4" />
                <ChevronDown className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {navItems.map((item) => (
                <DropdownMenuItem key={item.href} asChild>
                  <Link to={item.href}>{item.name}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <ThemeMenu />

        {/* User Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className={cn('flex items-center gap-2', isMinimalNav && 'h-8 px-2')}
            >
              <Avatar className={cn(isMinimalNav ? 'h-6 w-6' : 'h-8 w-8')}>
                <AvatarFallback className={cn(isMinimalNav && 'text-xs')}>
                  {user?.email?.substring(0, 2).toUpperCase() ?? 'U'}
                </AvatarFallback>
              </Avatar>
              {!isMinimalNav && (
                <>
                  <span className="text-sm font-medium">{user?.email ?? t('navbar.user')}</span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem asChild>
              <Link to="/settings/profile">
                <User className="mr-2 h-4 w-4" />
                {t('navbar.profile')}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to={isAdmin ? '/settings/organization' : '/settings/profile'}>
                <Settings className="mr-2 h-4 w-4" />
                {t('navbar.settings')}
              </Link>
            </DropdownMenuItem>
            {isAdmin && (
              <DropdownMenuItem onSelect={openSetupGuide}>
                <ListChecks className="mr-2 h-4 w-4" />
                {t('navbar.setupGuide')}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              {t('navbar.logOut')}
            </DropdownMenuItem>
            {access?.version && (
              <>
                <DropdownMenuSeparator />
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  {t('navbar.versionAndCommit', { version: access.version, commit: access.commit && ` (${access.commit.slice(0, 8)})` })}
                </p>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
