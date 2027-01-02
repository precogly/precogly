/** One signed version: read-only, with who signed and reviewed it. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { ChoiceField, NONE } from '@/features/organization/components/ChoiceField'
import { ListState } from '@/features/organization/components/ListState'
import { VersionContent } from '@/features/reports/VersionContent'
import { useCompare, useVersion, useVersions } from '@/features/threat-models/api/versions'
import { ChangeGroups } from './ChangeGroups'
import { ExportButton } from './ExportButton'
import { MarkReviewedDialog } from './MarkReviewedDialog'
import { VersionFacts } from './VersionFacts'

const WORKING_COPY = 'working'

export function VersionPage({
  threatModelId,
  versionNumber,
  canApprove,
}: {
  threatModelId: string
  versionNumber: number
  canApprove: boolean
}) {
  const { t } = useTranslation('threat-models')
  const [searchParams, setSearchParams] = useSearchParams()
  const [reviewing, setReviewing] = useState(false)
  const { data: version, isLoading } = useVersion(threatModelId, versionNumber)
  const { data: versions = [] } = useVersions(threatModelId)

  if (isLoading) return <ListState />
  if (!version) return <NotFoundNotice />

  const compareWith = searchParams.get('compare') ?? NONE
  const choices = [
    { value: NONE, label: t('versionPage.nothing') },
    { value: WORKING_COPY, label: t('versionPage.workingCopy') },
    ...versions
      .filter((other) => other.number !== null && other.number !== versionNumber)
      .map((other) => ({ value: String(other.number), label: `v${other.number}` })),
  ]

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{t('versionPage.vReadOnly', { versionNumber })}</CardTitle>
            <div className="flex items-center gap-2">
              <CopyLinkButton path={`/threat-models/${threatModelId}/versions/${versionNumber}`} />
              <ExportButton threatModelId={threatModelId} version={versionNumber} />
              {canApprove && (
                <Button size="sm" className="h-7 text-xs" onClick={() => setReviewing(true)}>
                  {t('versionPage.markReviewed')}
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <VersionFacts version={version} />
          <div className="max-w-xs">
            <ChoiceField
              label={t('versionPage.compareWith')}
              value={compareWith}
              choices={choices}
              onChange={(value) =>
                setSearchParams(value === NONE ? {} : { compare: value }, { replace: true })
              }
            />
          </div>
          {compareWith !== NONE && (
            <Comparison
              threatModelId={threatModelId}
              versionNumber={versionNumber}
              other={compareWith === WORKING_COPY ? undefined : Number(compareWith)}
            />
          )}
        </CardContent>
      </Card>
      <VersionContent threatModelId={Number(threatModelId)} versionNumber={versionNumber} />
      {reviewing && (
        <MarkReviewedDialog
          threatModelId={threatModelId}
          versionNumber={versionNumber}
          onClose={() => setReviewing(false)}
        />
      )}
    </div>
  )
}

/** Always read from the older copy to the newer one. */
function Comparison({
  threatModelId,
  versionNumber,
  other,
}: {
  threatModelId: string
  versionNumber: number
  other: number | undefined
}) {
  const { t } = useTranslation('threat-models')
  const from = other === undefined ? versionNumber : Math.min(versionNumber, other)
  const to = other === undefined ? undefined : Math.max(versionNumber, other)
  const { data: groups, error } = useCompare(threatModelId, { from, to })

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">
        {to === undefined
          ? t('comparison.changesToWorkingCopy', { from })
          : t('comparison.changesBetween', { from, to })}
      </h3>
      {groups ? <ChangeGroups groups={groups} /> : <ListState error={error} />}
    </div>
  )
}
