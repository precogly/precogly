import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { useUpdateOrganization } from '@/features/organization/api/organizations'
import {
  lastChangeText,
  SECOND_APPROVER_OPTIONS,
  SIGNOFF_OPTIONS,
} from '@/features/organization/lib/organization-settings'
import type { Organization } from '@/features/organization/types/organization'
import { FormError } from './FormError'
import { SettingChoice } from './SettingChoice'
import { TextField } from './TextField'

export function OrganizationForm({
  organization,
  canEdit,
}: {
  organization: Organization
  canEdit: boolean
}) {
  const { t } = useTranslation(['organization', 'common'])
  const updateOrganization = useUpdateOrganization()
  const [name, setName] = useState(organization.name)
  const [signoff, setSignoff] = useState(organization.threatModelSignoff)
  const [secondApprover, setSecondApprover] = useState(organization.secondApprover)
  const [risksOn, setRisksOn] = useState(organization.riskAssessmentsEnabled)

  const hasChanges =
    name !== organization.name ||
    signoff !== organization.threatModelSignoff ||
    secondApprover !== organization.secondApprover ||
    risksOn !== organization.riskAssessmentsEnabled

  const save = (event: FormEvent) => {
    event.preventDefault()
    // Not mutate's onSuccess: saving remounts this form, which would drop it.
    updateOrganization
      .mutateAsync({
        id: organization.id,
        data: {
          name: name.trim(),
          threatModelSignoff: signoff,
          secondApprover,
          riskAssessmentsEnabled: risksOn,
        },
      })
      .then(() => toast.success(t('organizationForm.organizationSaved')))
      .catch(() => {})
  }

  return (
    <Card>
      <CardContent>
        <form onSubmit={save} className="space-y-6">
          <TextField
            label={t('organizationForm.organizationName')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="max-w-md"
            maxLength={255}
            required
            disabled={!canEdit}
          />
          <SettingChoice
            title={t('organizationForm.threatModelSignOff')}
            options={SIGNOFF_OPTIONS}
            value={signoff}
            onChange={setSignoff}
            disabled={!canEdit}
          />
          <SettingChoice
            title={t('organizationForm.secondApprover')}
            description={t('organizationForm.coversEvidenceRiskAssessmentsOptOuts')}
            options={SECOND_APPROVER_OPTIONS}
            value={secondApprover}
            onChange={setSecondApprover}
            disabled={!canEdit}
          />
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{t('organizationForm.riskAssessments')}</h3>
            <label className="flex items-start gap-3 text-sm">
              <Checkbox
                aria-label={t('organizationForm.riskAssessments')}
                checked={risksOn}
                onCheckedChange={(checked) => setRisksOn(checked === true)}
                disabled={!canEdit}
                className="mt-0.5"
              />
              <span>
                <span className="font-medium">{t('organizationForm.on')}</span>
                <span className="text-muted-foreground">
                  {' '}
                  {t('organizationForm.riskAssessmentsRisksAndTheRisk')}
                </span>
              </span>
            </label>
          </div>
          <FormError error={updateOrganization.error} />
          <div className="flex flex-wrap items-center gap-4">
            {canEdit && (
              <Button
                type="submit"
                disabled={!hasChanges || !name.trim() || updateOrganization.isPending}
              >
                {updateOrganization.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                {t('common:save')}
              </Button>
            )}
            {organization.lastChange && (
              <span className="text-sm text-muted-foreground">
                {lastChangeText(organization.lastChange)}
              </span>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
