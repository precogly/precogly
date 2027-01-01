import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FormDialog } from '@/features/organization/components/FormDialog'

export function ReasonDialog({
  title,
  description,
  submitLabel,
  isPending,
  error,
  onSubmit,
  onClose,
}: {
  title: string
  description: string
  submitLabel: string
  isPending: boolean
  error: unknown
  onSubmit: (reason: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation('verifications')
  const [reason, setReason] = useState('')
  return (
    <FormDialog
      values={reason}
      title={title}
      description={description}
      submitLabel={submitLabel}
      isPending={isPending}
      canSubmit={reason.trim() !== ''}
      error={error}
      onSubmit={() => onSubmit(reason.trim())}
      onClose={onClose}
    >
      <div className="space-y-2">
        <Label htmlFor="reason">{t('reasonDialog.reason')}</Label>
        <Textarea id="reason" value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
    </FormDialog>
  )
}
