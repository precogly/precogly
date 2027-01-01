/** Settings, Change history: who changed access, settings and the portfolio. */

import { useTranslation } from 'react-i18next'
import { Card, CardContent } from '@/components/ui/card'
import { useAccessChanges } from '@/features/organization/api/organizations'
import { ChangeList } from '@/features/organization/components/ChangeList'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'
import { accessChangeWords } from '@/features/organization/lib/access-change-words'

export function ChangeHistorySettings() {
  const { t } = useTranslation('organization')
  const changes = useAccessChanges()

  return (
    <div className="space-y-4">
      <SettingsPageHeader
        title={t('changeHistorySettings.changeHistory')}
        description={t('changeHistorySettings.whoChangedAccessAndSettingsWho')}
      />
      <Card>
        <CardContent>
          <ChangeList
            label={t('changeHistorySettings.changeHistory')}
            query={changes}
            lines={changes.data?.pages
              .flatMap((page) => page.results)
              .map((change) => ({
                id: change.id,
                createdAt: change.createdAt,
                person: change.changedBy,
                words: accessChangeWords(change),
              }))}
          />
        </CardContent>
      </Card>
    </div>
  )
}
