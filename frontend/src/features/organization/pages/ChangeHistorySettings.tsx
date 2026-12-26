/** Settings, Change history: who changed access, settings and the portfolio. */

import { Card, CardContent } from '@/components/ui/card'
import { useAccessChanges } from '@/features/organization/api/organizations'
import { ChangeList } from '@/features/organization/components/ChangeList'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'
import { accessChangeWords } from '@/features/organization/lib/access-change-words'

export function ChangeHistorySettings() {
  const changes = useAccessChanges()

  return (
    <div className="space-y-4">
      <SettingsPageHeader
        title="Change history"
        description="Who changed access and settings, who created, renamed or deleted portfolio items, and who deleted threat models, controls and risks."
      />
      <Card>
        <CardContent>
          <ChangeList
            label="Change history"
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
