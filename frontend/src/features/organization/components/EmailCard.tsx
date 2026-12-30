/** Settings, Organization, Email: the mail server, for Admins. */

import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import {
  useDeleteEmailSettings,
  useEmailSettings,
  useSaveEmailSettings,
  useSendTestEmail,
  useSignInOptions,
} from '@/features/organization/api/organizations'
import type { EmailSettings } from '@/features/organization/types/organization'
import { ChoiceField } from './ChoiceField'
import { ConfirmDialog } from './ConfirmDialog'
import { FormError } from './FormError'
import { ListState } from './ListState'
import { TextField } from './TextField'

const SECURITY_CHOICES: Array<{ value: EmailSettings['security']; label: string }> = [
  { value: 'starttls', label: 'STARTTLS' },
  { value: 'tls', label: 'TLS' },
  { value: 'none', get label() { return i18n.t('organization:securityChoices.none') } },
]

export function EmailCard() {
  const { t } = useTranslation(['organization', 'common'])
  const { data, error, isSuccess } = useEmailSettings()
  // Counts removals, so the form starts empty again after one.
  const [removals, setRemovals] = useState(0)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('common:email')}</CardTitle>
        <CardDescription>
          {t('emailCard.usedForInvitationsAndPasswordResets')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isSuccess ? (
          <EmailForm
            key={removals}
            saved={data}
            onRemoved={() => setRemovals((count) => count + 1)}
          />
        ) : (
          <ListState error={error} />
        )}
      </CardContent>
    </Card>
  )
}

function EmailForm({ saved, onRemoved }: { saved: EmailSettings | null; onRemoved: () => void }) {
  const { t } = useTranslation(['organization', 'common'])
  const saveSettings = useSaveEmailSettings()
  const deleteSettings = useDeleteEmailSettings()
  const sendTest = useSendTestEmail()
  const signInOptions = useSignInOptions()
  const [host, setHost] = useState(saved?.host ?? '')
  const [port, setPort] = useState(String(saved?.port ?? 587))
  const [security, setSecurity] = useState(saved?.security ?? 'starttls')
  const [username, setUsername] = useState(saved?.username ?? '')
  const [fromAddress, setFromAddress] = useState(saved?.fromAddress ?? '')
  const [password, setPassword] = useState('')
  const [isReplacing, setIsReplacing] = useState(false)
  const [isRemoving, setIsRemoving] = useState(false)

  const showsPassword = !saved?.hasPassword || isReplacing
  const hasChanges =
    !saved ||
    host !== saved.host ||
    port !== String(saved.port) ||
    security !== saved.security ||
    username !== saved.username ||
    fromAddress !== saved.fromAddress ||
    password !== ''

  const save = (event: FormEvent) => {
    event.preventDefault()
    sendTest.reset()
    saveSettings.mutate(
      {
        host: host.trim(),
        port: Number(port),
        security,
        username,
        fromAddress: fromAddress.trim(),
        ...(password && { password }),
      },
      {
        onSuccess: () => {
          setPassword('')
          setIsReplacing(false)
          toast.success(t('emailForm.emailSettingsSaved'))
        },
      }
    )
  }

  return (
    <form onSubmit={save} className="space-y-4 max-w-md">
      <TextField
        label={t('emailForm.mailServer')}
        value={host}
        onChange={(event) => setHost(event.target.value)}
        required
      />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label={t('emailForm.port')}
          type="number"
          min={1}
          max={65535}
          value={port}
          onChange={(event) => setPort(event.target.value)}
          required
        />
        <ChoiceField
          label={t('emailForm.security')}
          value={security}
          choices={SECURITY_CHOICES}
          onChange={(value) => setSecurity(value as EmailSettings['security'])}
        />
      </div>
      <TextField
        label={t('emailForm.username')}
        value={username}
        autoComplete="off"
        onChange={(event) => setUsername(event.target.value)}
      />
      {showsPassword ? (
        <TextField
          label={t('emailForm.password')}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      ) : (
        <div className="space-y-2">
          <Label>{t('emailForm.password')}</Label>
          <div className="flex items-center gap-3 text-sm">
            {t('emailForm.saved')}
            <Button type="button" variant="outline" size="sm" onClick={() => setIsReplacing(true)}>
              {t('emailForm.replace')}
            </Button>
          </div>
        </div>
      )}
      <TextField
        label={t('emailForm.fromAddress')}
        type="email"
        value={fromAddress}
        onChange={(event) => setFromAddress(event.target.value)}
        required
      />
      {sendTest.data && (
        <p className="text-sm text-green-600 flex items-center gap-1 dark:text-green-400">
          <Check className="h-4 w-4" />
          {t('emailForm.testEmailSentTo', { sentTo: sendTest.data.sentTo })}
        </p>
      )}
      {saved && signInOptions.data?.canResetByEmail === false && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {t('emailForm.forgotPasswordSendsNoEmailYet')}
        </p>
      )}
      <FormError error={saveSettings.error ?? sendTest.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!hasChanges || saveSettings.isPending}>
          {saveSettings.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t('emailForm.saveEmail')}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={hasChanges || sendTest.isPending}
          title={hasChanges ? t('emailForm.saveFirst') : undefined}
          onClick={() => sendTest.mutate()}
        >
          {sendTest.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t('emailForm.sendTestEmail')}
        </Button>
        {saved && (
          <Button type="button" variant="ghost" onClick={() => setIsRemoving(true)}>
            {t('common:remove')}
          </Button>
        )}
      </div>
      {isRemoving && (
        <ConfirmDialog
          title={t('emailForm.removeEmailSettings')}
          description={t('emailForm.invitationsAndPasswordResetsWillNo')}
          confirmLabel={t('common:remove')}
          isPending={deleteSettings.isPending}
          error={deleteSettings.error}
          onConfirm={() =>
            deleteSettings.mutate(undefined, {
              onSuccess: () => {
                toast.success(t('emailForm.emailSettingsRemoved'))
                onRemoved()
              },
            })
          }
          onClose={() => setIsRemoving(false)}
        />
      )}
    </form>
  )
}
