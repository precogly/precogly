import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router-dom'
import { AlertCircle, AlertTriangle, Loader2, Shield } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { ApiError } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuthorizationRequest, useDecision } from '../api/consent'

/**
 * Asks the signed-in user whether an MCP client may act on their Precogly account.
 *
 * Allowing asks for the password again: a JWT proves only that the account signed in
 * within the last hour, not that the person at the keyboard knows the password.
 */
export function OAuthConsent() {
  const { t } = useTranslation('oauth')
  const location = useLocation()
  // The authorization request, as `/o/authorize/` redirected here with it.
  const query = location.search.replace(/^\?/, '')
  const { isAuthenticated, isLoading: authLoading } = useAuth()
  const pending = useAuthorizationRequest(query, isAuthenticated)
  const decision = useDecision(query)
  const [password, setPassword] = useState('')

  if (authLoading) {
    return <Centered><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></Centered>
  }
  if (!isAuthenticated) {
    const back = `${location.pathname}${location.search}`
    return <Navigate to={`/login?redirect=${encodeURIComponent(back)}`} replace />
  }
  if (pending.isLoading) {
    return <Centered><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></Centered>
  }
  if (pending.isError || !pending.data) {
    return (
      <Centered>
        <Card className="w-full max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="h-12 w-12 text-destructive mx-auto" />
            <h2 className="mt-4 text-xl font-semibold">{t('oAuthConsent.thisRequestCantBeUsed')}</h2>
            <p className="mt-2 text-muted-foreground">
              {t('oAuthConsent.theLinkIsIncompleteOrWas')}
            </p>
          </CardContent>
        </Card>
      </Centered>
    )
  }

  const { clientName, scopes, redirectUri, loopbackRedirect } = pending.data

  function decide(allow: boolean) {
    decision.mutate(allow ? { allow, password } : { allow }, {
      onSuccess: ({ redirectUrl }) => window.location.assign(redirectUrl),
    })
  }

  const passwordError =
    decision.error instanceof ApiError && decision.error.status === 400
      ? t('oAuthConsent.thatPasswordIsIncorrect')
      : null
  const requestGone = decision.error instanceof ApiError && decision.error.status === 404

  return (
    <Centered>
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="flex items-center gap-2 text-primary">
              <Shield className="h-8 w-8" />
              <span className="text-2xl font-bold">{t('oAuthConsent.precogly')}</span>
            </div>
          </div>
          {/* The registering client chose this name; React renders it as text. */}
          <CardTitle>{t('oAuthConsent.allowToAccessYourAccount', { clientName })}</CardTitle>
          <CardDescription>{t('oAuthConsent.itCanDoOnlyWhatYour')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-1 text-sm">
            {scopes.map((scope) => (
              <li key={scope.name}>{scope.description}</li>
            ))}
          </ul>

          <p className="text-xs text-muted-foreground break-all">
            <Trans t={t} i18nKey="oAuthConsent.youWillBeSentBackTo" values={{ redirectUri }} components={{ span: <span className="font-mono" /> }} />
          </p>

          {loopbackRedirect && (
            <div className="flex gap-2 p-3 text-sm bg-amber-500/10 rounded-md">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {t('oAuthConsent.thisClientRunsOnYourComputer')}
              </span>
            </div>
          )}

          {requestGone && (
            <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
              {t('oAuthConsent.thisRequestCantBeUsedStart')}
            </div>
          )}

          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              decide(true)
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="password">{t('oAuthConsent.confirmYourPasswordToAllow')}</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
              {passwordError && <p className="text-sm text-destructive">{passwordError}</p>}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                disabled={decision.isPending}
                onClick={() => decide(false)}
              >
                {t('oAuthConsent.deny')}
              </Button>
              <Button type="submit" className="flex-1" disabled={decision.isPending}>
                {decision.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('oAuthConsent.allow')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </Centered>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      {children}
    </div>
  )
}
