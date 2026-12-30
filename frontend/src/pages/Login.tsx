import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { safeRedirect } from '@/features/organization/lib/redirect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Shield, Loader2, Eye, EyeOff } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'

export function Login() {
  const { t } = useTranslation(['auth', 'common'])
  const [searchParams] = useSearchParams()
  // An invitation link sends its address along
  const [email, setEmail] = useState(searchParams.get('email') ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  // Check for redirect in query params first (from magic link), then location state
  const redirectParam = searchParams.get('redirect')
  const from = safeRedirect(redirectParam || (location.state as { from?: string })?.from)

  // Signing in on the way to the consent page is the first step of granting an MCP
  // client access; without saying so, a signed-out user cannot tell why they are here.
  const connectingClient = redirectParam?.startsWith('/oauth/consent') ?? false

  // Only an invitation makes an account
  const signupUrl = redirectParam?.startsWith('/invite/') ? `/signup?${searchParams}` : null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setIsLoading(true)

    try {
      await login({ email, password })
      navigate(from, { replace: true })
    } catch (err) {
      // The same words for every refusal, so they never tell who has an account.
      const isRefused = err instanceof ApiError && err.status === 400
      setError(isRefused ? t('login.wrongSignIn') : errorMessage(err))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="flex items-center gap-2 text-primary">
              <Shield className="h-8 w-8" />
              <span className="text-2xl font-bold">{t('login.precogly')}</span>
            </div>
          </div>
          <CardTitle>{t('login.welcomeBack')}</CardTitle>
          <CardDescription>
            {connectingClient
              ? t('login.signInToConnectAnMcp')
              : t('login.signInToYourAccountTo')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">{t('common:email')}</Label>
              <Input
                id="email"
                type="email"
                placeholder={t('login.youExampleCom')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">{t('login.password')}</Label>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t('login.yourPassword')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary"
                  aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                  title={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <div className="flex justify-end items-center mt-2">
                <Link
                  to="/forgot-password"
                  className="text-xs text-muted-foreground hover:text-primary"
                >
                  {t('login.forgotPassword')}
                </Link>
              </div>
            </div>

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('login.signIn')}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            {signupUrl ? (
              <>
                <Trans t={t} i18nKey="login.dontHaveAnAccountCreateOne" components={{ link: <Link to={signupUrl} className="text-primary hover:underline" /> }} />
              </>
            ) : (
              t('login.noAccountYetAskAnAdmin')
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
