import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Shield, Loader2, ArrowLeft, Mail } from 'lucide-react'
import { useRequestPasswordReset } from '@/api/auth'
import { useSignInOptions } from '@/features/organization/api/organizations'

export function ForgotPassword() {
  const { t } = useTranslation(['auth', 'common'])
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const requestReset = useRequestPasswordReset()
  const signInOptions = useSignInOptions()
  const hasNoEmail = signInOptions.data?.canResetByEmail === false

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    requestReset.mutate(email, {
      onSuccess: () => setSubmitted(true),
    })
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="flex justify-center mb-4">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                <Mail className="h-6 w-6 text-primary" />
              </div>
            </div>
            <CardTitle>{t('forgotPassword.checkYourEmail')}</CardTitle>
            <CardDescription>
              <Trans t={t} i18nKey="forgotPassword.weveSentPasswordResetInstructionsTo" values={{ email }} components={{ strong: <strong /> }} />
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground text-center">
              {t('forgotPassword.ifYouDontSeeTheEmail')}
            </p>
            <div className="flex flex-col gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setSubmitted(false)
                  requestReset.reset()
                }}
              >
                {t('forgotPassword.tryADifferentEmail')}
              </Button>
              <Link to="/login">
                <Button variant="ghost" className="w-full">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  {t('forgotPassword.backToSignIn')}
                </Button>
              </Link>
            </div>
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
              <span className="text-2xl font-bold">{t('forgotPassword.precogly')}</span>
            </div>
          </div>
          <CardTitle>{t('forgotPassword.forgotYourPassword')}</CardTitle>
          <CardDescription>
            {hasNoEmail
              ? t('forgotPassword.thisServerDoesNotSendEmail')
              : t('forgotPassword.enterYourEmailAndWellSend')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {signInOptions.isLoading ? (
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
          ) : (
            !hasNoEmail && (
              <form onSubmit={handleSubmit} className="space-y-4">
                {requestReset.isError && (
                  <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
                    {(requestReset.error as Error)?.message || t('forgotPassword.somethingWentWrongPleaseTryAgain')}
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="email">{t('common:email')}</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder={t('forgotPassword.youExampleCom')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    autoFocus
                  />
                </div>

                <Button type="submit" className="w-full" disabled={requestReset.isPending}>
                  {requestReset.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t('forgotPassword.sendResetLink')}
                </Button>
              </form>
            )
          )}

          <div className="mt-4 text-center">
            <Link
              to="/login"
              className="text-sm text-muted-foreground hover:text-primary inline-flex items-center"
            >
              <ArrowLeft className="mr-1 h-4 w-4" />
              {t('forgotPassword.backToSignIn')}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
