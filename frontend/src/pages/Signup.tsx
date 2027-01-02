import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Shield, Loader2, Eye, EyeOff } from 'lucide-react'
import { PasswordRules } from '@/components/PasswordRules'
import { errorMessage } from '@/lib/error-message'

export function Signup() {
  const { t } = useTranslation(['auth', 'common'])
  const { register } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  // An invitation link sends its address along, and the way back to it
  const redirectParam = searchParams.get('redirect')
  const invitedEmail = searchParams.get('email')
  const sharedItem = Number(searchParams.get('item')) || null
  const invitation = redirectParam?.startsWith('/invite/')
    ? decodeURIComponent(redirectParam.slice('/invite/'.length))
    : ''

  const [name, setName] = useState('')
  const [email, setEmail] = useState(invitedEmail || '')
  const [password1, setPassword1] = useState('')
  const [password2, setPassword2] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (password1 !== password2) {
      setError(t('signup.passwordsDoNotMatch'))
      return
    }

    setIsLoading(true)

    try {
      await register({ email, password1, password2, name: name.trim(), invitation })
      // The new account has accepted the invitation already.
      navigate(sharedItem ? `/portfolio/${sharedItem}` : '/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setIsLoading(false)
    }
  }

  // Build login URL preserving redirect
  const loginUrl = redirectParam ? `/login?${searchParams}` : '/login'

  if (!invitation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle>{t('signup.youNeedAnInvitation')}</CardTitle>
            <CardDescription>
              {t('signup.askAnAdminOfYourOrganization')}
            </CardDescription>
          </CardHeader>
          <CardContent className="text-center">
            <Link to="/login" className="text-sm text-primary hover:underline">
              {t('signup.goToSignIn')}
            </Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="flex items-center gap-2 text-primary">
              <Shield className="h-8 w-8" />
              <span className="text-2xl font-bold">{t('signup.precogly')}</span>
            </div>
          </div>
          <CardTitle>{t('signup.createAnAccount')}</CardTitle>
          <CardDescription>{t('signup.signUpToStartThreatModeling')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="name">{t('signup.nameOptional')}</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={255}
                autoComplete="name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">{t('common:email')}</Label>
              <Input
                id="email"
                type="email"
                placeholder={t('signup.youExampleCom')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                readOnly={!!invitedEmail}
                className={invitedEmail ? 'bg-muted' : ''}
              />
              {invitedEmail && (
                <p className="text-xs text-muted-foreground">
                  {t('signup.yourInvitationWasSentToThis')}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password1">{t('signup.password')}</Label>
              <div className="relative">
                <Input
                  id="password1"
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t('signup.createAPassword')}
                  value={password1}
                  onChange={(e) => setPassword1(e.target.value)}
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary"
                  aria-label={showPassword ? t('signup.hidePassword') : t('signup.showPassword')}
                  title={showPassword ? t('signup.hidePassword') : t('signup.showPassword')}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <PasswordRules />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password2">{t('signup.confirmPassword')}</Label>
              <div className="relative">
                <Input
                  id="password2"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder={t('signup.confirmYourPassword')}
                  value={password2}
                  onChange={(e) => setPassword2(e.target.value)}
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary"
                  aria-label={showConfirmPassword ? t('signup.hidePassword') : t('signup.showPassword')}
                  title={showConfirmPassword ? t('signup.hidePassword') : t('signup.showPassword')}
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('signup.createAccount')}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            <Trans t={t} i18nKey="signup.alreadyHaveAnAccountSignIn" components={{ link: <Link to={loginUrl} className="text-primary hover:underline" /> }} />
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
