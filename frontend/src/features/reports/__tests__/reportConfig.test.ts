import { describe, expect, it } from 'vitest'
import type { ThreatModelVersion } from '@/features/portfolio/types/sign-off'
import { modelReportParts } from '../lib/model-report-parts'
import { defaultChoice, versionLabel } from '../lib/version-label'
import { modelReport } from './report-fixtures'

const version: ThreatModelVersion = {
  id: 9,
  threatModel: 1,
  number: 3,
  state: 'approved',
  note: '',
  submittedBy: null,
  submittedAt: '2026-10-29T12:00:00Z',
  signedBy: { id: 1, name: 'S. Haddad', email: 's@example.com' },
  signedAt: '2026-10-30T12:00:00Z',
  signMethod: 'second-person',
  overrideReason: '',
  lastChange: 4,
  reviews: [],
  createdAt: '2026-10-29T12:00:00Z',
}
const inReview: ThreatModelVersion = {
  ...version,
  id: 10,
  number: null,
  state: 'in-review',
  signedAt: null,
  signedBy: null,
}

describe('version labels', () => {
  it('says which copy the report shows', () => {
    expect(versionLabel(null)).toBe('Working copy')
    expect(versionLabel(version)).toBe('v3 · approved Oct 30, 2026 · S. Haddad')
    expect(versionLabel(inReview)).toBe('Copy in review, submitted Oct 29, 2026')
  })

  it('starts at the latest signed version, or the working copy without one', () => {
    expect(defaultChoice([inReview, version, { ...version, id: 8, number: 2 }])).toBe(3)
    expect(defaultChoice([inReview])).toBe('working')
  })
})

describe('report types', () => {
  it('lists what a tester needs in the pentest scope', () => {
    const titles = modelReportParts(modelReport, 'pentest').map((part) => part.title)
    expect(titles).toEqual([
      'Scope',
      'Entry points',
      'Exposed components and flows',
      'Boundaries',
      'Open threats',
      'Assumptions',
    ])
  })
})
