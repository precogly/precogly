import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Shield, Loader2, CheckCircle2, AlertCircle } from 'lucide-react'
import { useConfirmPasswordReset } from '@/api/auth'
import { PasswordRules } from '@/components/PasswordRules'
import { errorMessage } from '@/lib/error-message'

export function ResetPassword() {
  const { t } = useTranslation('auth')
  const { uid, token } = useParams<{ uid: string; token: string }>()
  const navigate = useNavigate()
  const [password1, setPassword1] = useState('')
  const [password2, setPassword2] = useState('')
  const [error, setError] = useState('')
  const confirmReset = useConfirmPasswordReset()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (password1 !== password2) {
      setError(t('resetPassword.passwordsDoNotMatch'))
      return
    }

    if (!uid || !token) {
      setError(t('resetPassword.invalidResetLink'))
      return
    }

    confirmReset.mutate(
      { uid, token, newPassword1: password1, newPassword2: password2 },
      {
        onError: (err) => setError(errorMessage(err, t('resetPassword.failedToResetPassword'))),
      }
    )
  }

  // Invalid link (missing params)
  if (!uid || !token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6">
            <div className="text-center">
              <AlertCircle className="h-12 w-12 text-destructive mx-auto" />
              <h2 className="mt-4 text-xl font-semibold">{t('resetPassword.invalidResetLinkTitle')}</h2>
              <p className="mt-2 text-muted-foreground">
                {t('resetPassword.thisPasswordResetLinkIsInvalid')}
              </p>
              <Link
                to="/forgot-password"
                className="mt-4 inline-block text-primary hover:underline"
              >
                {t('resetPassword.requestANewResetLink')}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Success state
  if (confirmReset.isSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="flex justify-center mb-4">
              <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center dark:bg-green-950">
                <CheckCircle2 className="h-6 w-6 text-green-600 dark:text-green-400" />
              </div>
            </div>
            <CardTitle>{t('resetPassword.passwordResetSuccessful')}</CardTitle>
            <CardDescription>
              {t('resetPassword.yourPasswordHasBeenChangedYou')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate('/login')} className="w-full">
              {t('resetPassword.signIn')}
            </Button>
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
              <span className="text-2xl font-bold">{t('resetPassword.precogly')}</span>
            </div>
          </div>
          <CardTitle>{t('resetPassword.resetYourPassword')}</CardTitle>
          <CardDescription>{t('resetPassword.enterYourNewPasswordBelow')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {(error || confirmReset.isError) && (
              <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
                {error || t('resetPassword.thisResetLinkIsInvalidOr')}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="password1">{t('resetPassword.newPassword')}</Label>
              <Input
                id="password1"
                type="password"
                placeholder={t('resetPassword.enterNewPassword')}
                value={password1}
                onChange={(e) => setPassword1(e.target.value)}
                required
                autoComplete="new-password"
                autoFocus
              />
              <PasswordRules />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password2">{t('resetPassword.confirmNewPassword')}</Label>
              <Input
                id="password2"
                type="password"
                placeholder={t('resetPassword.confirmNewPasswordPlaceholder')}
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                required
                autoComplete="new-password"
              />
            </div>

            <Button type="submit" className="w-full" disabled={confirmReset.isPending}>
              {confirmReset.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('resetPassword.resetPassword')}
            </Button>
          </form>

          {confirmReset.isError && (
            <div className="mt-4 text-center">
              <Link
                to="/forgot-password"
                className="text-sm text-primary hover:underline"
              >
                {t('resetPassword.requestANewResetLink')}
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
