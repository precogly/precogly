/** Who signed a version and who reviewed it. */

import { useTranslation } from 'react-i18next'
import { personName, signedLine } from './labels'
import { REVIEW_KIND_LABELS } from '@/features/portfolio/types/sign-off'
import type { ThreatModelVersion } from '@/features/threat-models/types/core'
import { formatDate } from '@/lib/format'

export function VersionFacts({ version }: { version: ThreatModelVersion }) {
  const { t } = useTranslation('threat-models')
  const signature =
    version.signMethod === 'self'
      ? t('versionFacts.selfApproved')
      : version.signMethod === 'admin-override'
        ? t('versionFacts.adminOverride', { overrideReason: version.overrideReason })
        : version.signMethod === 'second-person'
          ? t('versionFacts.approvedByASecondPerson')
          : ''

  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-muted-foreground">{t('versionFacts.version')}</dt>
      <dd>
        {t('versionFacts.versionAndSignature', {
          number: version.number,
          signature: signedLine(version),
        })}
      </dd>
      {version.submittedBy && (
        <>
          <dt className="text-muted-foreground">{t('versionFacts.submittedBy')}</dt>
          <dd>
            {personName(version.submittedBy)}, {formatDate(version.submittedAt)}
          </dd>
        </>
      )}
      {signature && (
        <>
          <dt className="text-muted-foreground">{t('versionFacts.how')}</dt>
          <dd>{signature}</dd>
        </>
      )}
      {version.note && (
        <>
          <dt className="text-muted-foreground">{t('versionFacts.note')}</dt>
          <dd className="whitespace-pre-line">{version.note}</dd>
        </>
      )}
      <dt className="text-muted-foreground">{t('versionFacts.reviews')}</dt>
      <dd>
        {version.reviews.length === 0 ? (
          t('versionFacts.notReviewed')
        ) : (
          <ul className="space-y-1">
            {version.reviews.map((review) => (
              <li key={review.id}>
                {personName(review.reviewer)}, {formatDate(review.createdAt)} ·{' '}
                {REVIEW_KIND_LABELS[review.kind]}
                {review.comment && (
                  <p className="whitespace-pre-line text-muted-foreground">{review.comment}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </dd>
    </dl>
  )
}
