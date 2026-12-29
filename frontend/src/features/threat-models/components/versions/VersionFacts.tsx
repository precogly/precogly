/** Who signed a version and who reviewed it. */

import { personName, signedLine } from './labels'
import { REVIEW_KIND_LABELS } from '@/features/portfolio/types/sign-off'
import type { ThreatModelVersion } from '@/features/threat-models/types/core'
import { formatDate } from '@/lib/format'

export function VersionFacts({ version }: { version: ThreatModelVersion }) {
  const signature =
    version.signMethod === 'self'
      ? 'Self-approved'
      : version.signMethod === 'admin-override'
        ? `Admin override: ${version.overrideReason}`
        : version.signMethod === 'second-person'
          ? 'Approved by a second person'
          : ''

  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-muted-foreground">Version</dt>
      <dd>
        v{version.number} {signedLine(version)}
      </dd>
      {version.submittedBy && (
        <>
          <dt className="text-muted-foreground">Submitted by</dt>
          <dd>
            {personName(version.submittedBy)}, {formatDate(version.submittedAt)}
          </dd>
        </>
      )}
      {signature && (
        <>
          <dt className="text-muted-foreground">How</dt>
          <dd>{signature}</dd>
        </>
      )}
      {version.note && (
        <>
          <dt className="text-muted-foreground">Note</dt>
          <dd className="whitespace-pre-line">{version.note}</dd>
        </>
      )}
      <dt className="text-muted-foreground">Reviews</dt>
      <dd>
        {version.reviews.length === 0 ? (
          'Not reviewed'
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
