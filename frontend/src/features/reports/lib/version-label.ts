import { formatDay } from '@/features/portfolio/lib/figures'
import type { ThreatModelVersion } from '@/features/portfolio/types/sign-off'

/** "v3 · approved 30 Oct 2026 · S. Haddad"; null is the working copy. */
export function versionLabel(version: ThreatModelVersion | null): string {
  if (!version) return 'Working copy'
  if (version.number === null) {
    const what = version.state === 'in-review' ? 'Copy in review' : 'Copy sent back'
    return `${what}, submitted ${formatDay(version.submittedAt)}`
  }
  const word = version.state === 'approved' ? 'approved' : 'attested'
  const signer = version.signedBy?.name || version.signedBy?.email
  return [`v${version.number}`, `${word} ${formatDay(version.signedAt)}`, signer]
    .filter(Boolean)
    .join(' · ')
}

export type VersionChoice = number | 'review' | 'working'

/** What the report shows until someone picks: the latest signed version. */
export function defaultChoice(versions: ThreatModelVersion[]): VersionChoice {
  const numbers = versions.flatMap((version) => version.number ?? [])
  return numbers.length ? Math.max(...numbers) : 'working'
}
