import { useTranslation } from 'react-i18next'

/** Tells the assessor and the approver where no threats could come from. */
export function WithoutThreatModel({ itemNames }: { itemNames: string[] }) {
  const { t } = useTranslation('risks')
  if (itemNames.length === 0) return null
  return (
    <p className="text-sm text-muted-foreground">
      {t('withoutThreatModel.noThreatModelSoNoThreats', { itemNames: itemNames.join(', ') })}
    </p>
  )
}
