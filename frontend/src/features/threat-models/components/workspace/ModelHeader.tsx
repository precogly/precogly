/** Item path, version picker and the actions on a threat model. */

import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ChevronLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { usePortfolioItem } from '@/features/portfolio/api/portfolio'
import { ExportButton } from '@/features/threat-models/components/versions/ExportButton'
import { NoteDialog } from '@/features/threat-models/components/versions/NoteDialog'
import { SignDialog } from '@/features/threat-models/components/versions/SignDialog'
import { VersionPicker } from '@/features/threat-models/components/versions/VersionPicker'
import type { VersionRef } from '@/features/threat-models/api/versions'
import type { ThreatModel } from '@/features/threat-models/types/core'

export function ModelHeader({
  threatModel,
  version,
  canEdit,
  canApprove,
  onOpenDetails,
}: {
  threatModel: ThreatModel
  /** Undefined is the working copy. */
  version?: VersionRef
  canEdit: boolean
  canApprove: boolean
  onOpenDetails: () => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const { organization } = useWorkspace()
  const [dialog, setDialog] = useState<'note' | 'sign' | null>(null)
  const needsApproval = organization?.threatModelSignoff === 'security-approves'
  const signOff = threatModel.signOff
  const lastNumber = signOff?.lastVersion?.number
  const isWorkingCopy = version === undefined

  return (
    <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ItemPath threatModel={threatModel} />
        <span className="truncate font-semibold">{threatModel.name}</span>
        <VersionPicker threatModelId={threatModel.id} current={version} />
      </div>
      {isWorkingCopy && (
        <div className="flex flex-wrap items-center gap-2">
          {canApprove && signOff?.waitingVersion?.state === 'in-review' && (
            <Button asChild variant="outline" size="sm" className="h-7 text-xs">
              <Link to={`/threat-models/${threatModel.id}/versions/review`}>{t('modelHeader.reviewSubmittedCopy')}</Link>
            </Button>
          )}
          {lastNumber && signOff?.changedSince && (
            <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
              <Link to={`/threat-models/${threatModel.id}/versions/${lastNumber}?compare=working`}>
                {t('modelHeader.compareWithV', { lastNumber })}
              </Link>
            </Button>
          )}
          {canEdit && (
            <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => setDialog('note')}>
              <Plus className="h-3 w-3" />
              {t('modelHeader.note')}
            </Button>
          )}
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onOpenDetails}>
            {t('common:details')}
          </Button>
          <ExportButton threatModelId={threatModel.id} />
          {canEdit && (
            <Button size="sm" className="h-7 text-xs" onClick={() => setDialog('sign')}>
              {needsApproval ? t('modelHeader.submitForReview') : t('modelHeader.attestAsV', { lastNumber: (lastNumber ?? 0) + 1 })}
            </Button>
          )}
        </div>
      )}
      {dialog === 'note' && <NoteDialog threatModelId={threatModel.id} onClose={() => setDialog(null)} />}
      {dialog === 'sign' && (
        <SignDialog threatModel={threatModel} needsApproval={needsApproval} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}

function ItemPath({ threatModel }: { threatModel: ThreatModel }) {
  const { t } = useTranslation('threat-models')
  const { data: item } = usePortfolioItem(threatModel.portfolioItem)
  const itemPath = `/portfolio/${threatModel.portfolioItem}/threat-models`

  return (
    <nav aria-label={t('itemPath.breadcrumb')} className="flex items-center gap-1 text-xs text-muted-foreground">
      <ChevronLeft className="h-3 w-3" />
      {item?.path?.map((ancestor) => (
        <Fragment key={ancestor.id}>
          {ancestor.canOpen ? (
            <Link to={`/portfolio/${ancestor.id}`} className="hover:text-foreground">
              {ancestor.name}
            </Link>
          ) : (
            <span>{ancestor.name}</span>
          )}
          <span>/</span>
        </Fragment>
      ))}
      <Link to={itemPath} className="hover:text-foreground">
        {threatModel.portfolioItemName}
      </Link>
      <span>/</span>
    </nav>
  )
}
