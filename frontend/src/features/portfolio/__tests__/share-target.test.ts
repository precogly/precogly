import { describe, expect, it } from 'vitest'
import { orgUnitChoices, readShareTarget } from '../lib/share-target'

const units = orgUnitChoices([
  { id: 1, name: 'Platform', parentName: 'Retail' },
  { id: 2, name: 'Platform', parentName: 'Cards' },
  { id: 3, name: 'Security', parentName: 'Harbour Bank' },
])

describe('share target', () => {
  it('names the parent only when two OUs have the same name', () => {
    expect(units.map((unit) => unit.label)).toEqual([
      'Platform (Retail)',
      'Platform (Cards)',
      'Security',
    ])
  })

  it('reads an OU by name, or an email address', () => {
    expect(readShareTarget(' security ', units)).toMatchObject({ kind: 'org-unit', id: 3 })
    expect(readShareTarget('kim@harbour.test', units)).toEqual({
      kind: 'person',
      email: 'kim@harbour.test',
    })
    expect(readShareTarget('Platform', units)).toBeNull()
    expect(readShareTarget('', units)).toBeNull()
  })
})
