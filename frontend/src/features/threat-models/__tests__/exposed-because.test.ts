import { expect, it } from 'vitest'
import type { Control } from '@/features/verifications/types/control'
import { exposedBecause } from '../components/analysis/exposed-because'
import type { ThreatControlLink } from '../types/threat'
import { makeControl, makeThreat } from './threat-fixtures'

function why(...controls: Partial<Control>[]) {
  const links = controls.map((values, index) => ({
    id: index,
    control: makeControl(index + 1, values),
    targets: [],
  }))
  return exposedBecause(makeThreat(1, { controls: links as unknown as ThreatControlLink[] }))
}

it('says why a threat is exposed', () => {
  expect(why()).toBe('It has no controls yet.')
  expect(why({ status: 'rejected' })).toBe('It has no controls yet.')
  expect(why({ status: 'proposed' })).toBe('C1 is only proposed.')
  expect(why({ status: 'recommended' })).toBe('C1 is only recommended.')
  expect(why({ status: 'proposed' }, { status: 'recommended' })).toBe(
    'Its controls are only proposed or recommended.'
  )
  expect(why({ status: 'implemented', verification: 'verified' }, { status: 'implemented', verification: 'failing' })).toBe(
    'C2 is failing.'
  )
  expect(why({ status: 'implemented', verification: 'not-checked' })).toBe(
    "Its controls don't apply to this item any more."
  )
})

it('says nothing about any other status', () => {
  expect(exposedBecause(makeThreat(1, { status: 'mitigated' }))).toBeNull()
  expect(exposedBecause(makeThreat(1, { status: null }))).toBeNull()
})
