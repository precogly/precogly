import i18n from '@/i18n'
import type { ThreatModelVersion } from '@/features/portfolio/types/sign-off'
import { formatDate } from '@/lib/format'

/** "v3 · approved Oct 30, 2026 · S. Haddad"; null is the working copy. */
export function versionLabel(version: ThreatModelVersion | null): string {
  if (!version) return i18n.t('reports:versionLabel.workingCopy')
  if (version.number === null) {
    const what = version.state === 'in-review' ? i18n.t('reports:versionLabel.copyInReview') : i18n.t('reports:versionLabel.copySentBack')
    return i18n.t('reports:versionLabel.submitted', { what, date: formatDate(version.submittedAt) })
  }
  const date = formatDate(version.signedAt)
  const signed =
    version.state === 'approved'
      ? i18n.t('reports:versionLabel.approvedOn', { date })
      : i18n.t('reports:versionLabel.attestedOn', { date })
  const signer = version.signedBy?.name || version.signedBy?.email
  return [`v${version.number}`, signed, signer]
    .filter(Boolean)
    .join(' · ')
}

export type VersionChoice = number | 'review' | 'working'

/** What the report shows until someone picks: the latest signed version. */
export function defaultChoice(versions: ThreatModelVersion[]): VersionChoice {
  const numbers = versions.flatMap((version) => version.number ?? [])
  return numbers.length ? Math.max(...numbers) : 'working'
}
