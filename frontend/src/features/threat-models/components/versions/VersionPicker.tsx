/** Working copy, a signed version, or the copy in review. */

import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useVersions, type VersionRef } from '@/features/threat-models/api/versions'
import { formatDate } from '@/lib/format'

export function VersionPicker({
  threatModelId,
  current,
}: {
  threatModelId: string
  /** Undefined is the working copy. */
  current?: VersionRef
}) {
  const { t } = useTranslation('threat-models')
  const navigate = useNavigate()
  const { data: versions = [] } = useVersions(threatModelId)
  const signed = versions
    .filter((version) => version.number !== null)
    .sort((first, second) => second.number! - first.number!)
  const inReview = versions.find((version) => version.state === 'in-review')

  const label =
    current === undefined ? t('versionPicker.workingCopy') : current === 'review' ? t('versionPicker.inReview') : `v${current}`

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" aria-label={t('versionPicker.version')}>
          {label}
          <ChevronDown className="h-3 w-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => navigate(`/threat-models/${threatModelId}/overview`)}>
          {t('versionPicker.workingCopy')}
        </DropdownMenuItem>
        {inReview && (
          <DropdownMenuItem
            onSelect={() => navigate(`/threat-models/${threatModelId}/versions/review`)}
          >
            {t('versionPicker.inReview')}
          </DropdownMenuItem>
        )}
        {signed.map((version) => (
          <DropdownMenuItem
            key={version.id}
            onSelect={() => navigate(`/threat-models/${threatModelId}/versions/${version.number}`)}
          >
            {version.state === 'approved'
              ? t('versionPicker.approvedOn', {
                  number: version.number,
                  date: formatDate(version.signedAt),
                })
              : t('versionPicker.attestedOn', {
                  number: version.number,
                  date: formatDate(version.signedAt),
                })}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
