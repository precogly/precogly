import { useTranslation } from 'react-i18next'
import { Checkbox } from '@/components/ui/checkbox'

export function OrgUnitAdminField({
  orgUnitName,
  checked,
  onChange,
}: {
  orgUnitName: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const { t } = useTranslation('organization')
  return (
    <label className="flex items-start gap-3 text-sm">
      <Checkbox
        aria-label={t('orgUnitAdminField.adminOfThisOu')}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        className="mt-0.5"
      />
      <span>
        <span className="font-medium">{t('orgUnitAdminField.adminOfThisOu')}</span>
        <span className="text-muted-foreground">
          {' '}
          {t('orgUnitAdminField.addsAndRemovesPeopleInAnd', { orgUnitName })}
        </span>
      </span>
    </label>
  )
}
