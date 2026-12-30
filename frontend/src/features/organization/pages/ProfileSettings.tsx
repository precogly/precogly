/**
 * User profile settings page.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/contexts/AuthContext'
import { useChangePassword } from '@/api/auth'
import { ApiError } from '@/lib/api'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PasswordRules } from '@/components/PasswordRules'
import { Button } from '@/components/ui/button'
import { Loader2, Check, AlertCircle } from 'lucide-react'

export function ProfileSettings() {
  const { t } = useTranslation(['organization', 'common'])
  const { user } = useAuth()
  const changePasswordMutation = useChangePassword()

  const [oldPassword, setOldPassword] = useState('')
  const [newPassword1, setNewPassword1] = useState('')
  const [newPassword2, setNewPassword2] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPasswordSuccess(false)
    setPasswordError(null)

    changePasswordMutation.mutate(
      { email: user?.email ?? '', oldPassword, newPassword1, newPassword2 },
      {
        onSuccess: () => {
          setOldPassword('')
          setNewPassword1('')
          setNewPassword2('')
          setPasswordSuccess(true)
        },
        onError: (error) => {
          let message = t('profileSettings.failedToChangePasswordPleaseTry')
          if (error instanceof ApiError && error.data && typeof error.data === 'object') {
            const data = error.data as Record<string, unknown>
            if (data.old_password) {
              const msgs = Array.isArray(data.old_password) ? data.old_password : [data.old_password]
              message = t('profileSettings.currentPasswordIsIncorrect', { msgs: msgs.join(', ') })
            } else {
              const allMessages = Object.values(data).flat()
              if (allMessages.length > 0) {
                message = String(allMessages.join(', '))
              }
            }
          }
          setPasswordError(message)
        },
      }
    )
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('profileSettings.profileInformation')}</CardTitle>
          <CardDescription>
            {t('profileSettings.yourPersonalAccountInformation')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">{t('common:email')}</Label>
            <Input
              id="email"
              type="email"
              value={user?.email ?? ''}
              disabled
              className="max-w-md"
            />
            <p className="text-xs text-muted-foreground">
              {t('profileSettings.contactSupportToChangeYourEmail')}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('profileSettings.changePassword')}</CardTitle>
          <CardDescription>
            {t('profileSettings.updateYourAccountPassword')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
            <div className="space-y-2">
              <Label htmlFor="old-password">{t('profileSettings.currentPassword')}</Label>
              <Input
                id="old-password"
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-password1">{t('profileSettings.newPassword')}</Label>
              <Input
                id="new-password1"
                type="password"
                value={newPassword1}
                onChange={(e) => setNewPassword1(e.target.value)}
                required
              />
              <PasswordRules />
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-password2">{t('profileSettings.confirmNewPassword')}</Label>
              <Input
                id="new-password2"
                type="password"
                value={newPassword2}
                onChange={(e) => setNewPassword2(e.target.value)}
                required
              />
            </div>

            {passwordError && (
              <p className="text-sm text-destructive flex items-center gap-1">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {passwordError}
              </p>
            )}

            <div className="flex items-center gap-3">
              <Button
                type="submit"
                disabled={changePasswordMutation.isPending || !oldPassword || !newPassword1 || !newPassword2}
              >
                {changePasswordMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                {t('profileSettings.changePassword')}
              </Button>
              {passwordSuccess && (
                <span className="text-sm text-green-600 flex items-center gap-1 dark:text-green-400">
                  <Check className="h-4 w-4" />
                  {t('profileSettings.passwordChangedSuccessfully')}
                </span>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
