import i18n from '@/i18n'
import type { ExternalReference, ExternalReferenceInput, ReferenceSubject } from '../types'

/** `portfolio_item=3`: query strings are not converted to snake_case. */
export function subjectQuery(subject: ReferenceSubject): string {
  const [[name, id]] = Object.entries(subject)
  return `${name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)}=${id}`
}

/** "jira-acme SEC-12", or the link when that is all there is. */
export function referenceLabel(reference: Pick<ExternalReference, 'source' | 'externalId' | 'url'>) {
  return [reference.source, reference.externalId].filter(Boolean).join(' ') || reference.url
}

/** What the syncing tool wrote: "version 3 · synced Dec 1, 2026". */
export function syncText(
  reference: Pick<ExternalReference, 'externalVersion' | 'lastSyncedAt'>,
  formatDate: (value: string) => string
): string {
  return [
    reference.externalVersion && i18n.t('references:referenceText.version', { externalVersion: reference.externalVersion }),
    reference.lastSyncedAt && i18n.t('references:referenceText.synced', { date: formatDate(reference.lastSyncedAt) }),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The rules of the API, so the button only works when it would accept it. */
export function canSaveReference(values: ExternalReferenceInput): boolean {
  if (values.externalId.trim()) return values.source.trim() !== ''
  return values.relation === 'related' && values.url.trim() !== ''
}
