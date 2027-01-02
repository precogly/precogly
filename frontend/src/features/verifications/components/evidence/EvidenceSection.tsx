import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { ListState } from '@/features/organization/components/ListState'
import { errorMessage } from '@/lib/error-message'
import { formatDate } from '@/lib/format'
import { useDeleteEvidence, useEvidenceList } from '../../api/evidence'
import type { Evidence, EvidenceSubject } from '../../types/evidence'
import { personName } from '../format'
import { AddEvidenceDialog } from './AddEvidenceDialog'
import { EvidenceLinks } from './EvidenceLinks'
import { ReviewEvidenceDialog } from './ReviewEvidenceDialog'

type OpenDialog = { kind: 'add' } | { kind: 'edit' | 'review'; evidenceId: number } | null

export function EvidenceSection({
  subject,
  portfolioItemId,
  canWrite,
  canApprove,
  hint,
}: {
  subject: EvidenceSubject
  portfolioItemId: number
  canWrite: boolean
  canApprove: boolean
  /** For people who can add evidence. */
  hint?: string
}) {
  const { t } = useTranslation('verifications')
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const query =
    'control' in subject
      ? `control=${subject.control}`
      : `requirement=${subject.requirement}&portfolio_item=${portfolioItemId}`
  const { data: records, error } = useEvidenceList(query)

  return (
    <section className="space-y-3" aria-label={t('evidenceSection.evidence')}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{t('evidenceSection.evidence')}</h3>
        {canWrite && (
          <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'add' })}>
            <Plus className="mr-1 h-4 w-4" />
            {t('evidenceSection.addEvidence')}
          </Button>
        )}
      </div>
      {canWrite && hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {!records ? (
        <ListState error={error} />
      ) : records.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('evidenceSection.noEvidenceYet')}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {records.map((record) => (
            <EvidenceRow
              key={record.id}
              record={record}
              subject={subject}
              canWrite={canWrite}
              canApprove={canApprove}
              onOpen={(kind) => setDialog({ kind, evidenceId: record.id })}
            />
          ))}
        </ul>
      )}
      {dialog?.kind === 'add' && (
        <AddEvidenceDialog
          portfolioItemId={portfolioItemId}
          controls={'control' in subject ? [subject.control] : []}
          requirements={'requirement' in subject ? [subject.requirement] : []}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'edit' && (
        <AddEvidenceDialog
          portfolioItemId={portfolioItemId}
          test={dialog.evidenceId}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'review' && (
        <ReviewEvidenceDialog evidenceId={dialog.evidenceId} onClose={() => setDialog(null)} />
      )}
    </section>
  )
}

function EvidenceRow({
  record,
  subject,
  canWrite,
  canApprove,
  onOpen,
}: {
  record: Evidence
  subject: EvidenceSubject
  canWrite: boolean
  canApprove: boolean
  onOpen: (kind: 'edit' | 'review') => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const { user } = useAuth()
  const deleteEvidence = useDeleteEvidence()
  const target = record.targets.find((candidate) =>
    'control' in subject
      ? candidate.control === subject.control
      : candidate.requirement === subject.requirement
  )
  const isMine = record.addedBy?.id === user?.pk
  const awaiting = record.state === 'awaiting-review'

  return (
    <li className="space-y-2 p-3 text-sm">
      {record.plan && (
        <p className="text-muted-foreground">
          {record.planName} · {record.name}
        </p>
      )}
      {record.text && <p className="whitespace-pre-wrap">{record.text}</p>}
      <EvidenceLinks links={record.links} />
      <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
        {record.addedAt && (
          <span>
            {t('evidenceRow.addedBy', { personName: personName(record.addedBy), date: formatDate(record.addedAt) })}
          </span>
        )}
        {record.state === 'open' && <Badge variant="secondary">{t('evidenceRow.noResultYet')}</Badge>}
        {awaiting && <Badge variant="secondary">{t('evidenceRow.awaitingReview')}</Badge>}
        {record.state === 'reviewed' && (
          <span>
            <span className={target?.outcome === 'fail' ? 'font-medium text-destructive' : ''}>
              {target?.outcome === 'fail' ? t('evidenceRow.failed') : t('evidenceRow.accepted')} {formatDate(record.reviewedAt)}
            </span>{' '}
            · {personName(record.reviewer)}
            {record.approvalMethod === 'self' && ` · ${t('evidenceRow.selfApproved')}`}
            {record.approvalMethod === 'admin-override' &&
              ` · ${t('evidenceRow.adminOverride', { reason: record.overrideReason })}`}
          </span>
        )}
      </div>
      {target?.comment && <p className="whitespace-pre-wrap">&quot;{target.comment}&quot;</p>}
      <div className="flex flex-wrap gap-2">
        {awaiting && canApprove && (
          <Button size="sm" onClick={() => onOpen('review')}>
            {t('evidenceRow.review')}
          </Button>
        )}
        {record.state === 'open' && canWrite && (
          <Button size="sm" variant="outline" onClick={() => onOpen('edit')}>
            {t('evidenceRow.recordResult')}
          </Button>
        )}
        {awaiting && canWrite && isMine && (
          <Button size="sm" variant="outline" onClick={() => onOpen('edit')}>
            {t('common:edit')}
          </Button>
        )}
        {awaiting && canWrite && isMine && !record.plan && (
          <Button
            size="sm"
            variant="ghost"
            disabled={deleteEvidence.isPending}
            onClick={() =>
              deleteEvidence.mutate(record.id, {
                onSuccess: () => toast.success(t('evidenceRow.evidenceTakenBack')),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            {t('evidenceRow.takeBack')}
          </Button>
        )}
      </div>
    </li>
  )
}
