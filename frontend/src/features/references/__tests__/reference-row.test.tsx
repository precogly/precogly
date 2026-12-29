import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ReferenceRow } from '../components/ExternalReferences'

const reference = {
  id: 1,
  relation: 'same-as' as const,
  source: 'grc',
  externalId: 'CTL-7',
  url: 'https://grc.example/7',
  externalVersion: '3',
  lastSyncedAt: null,
}
const row = (changes = {}, canEdit = false) =>
  renderToStaticMarkup(
    <ReferenceRow
      reference={{ ...reference, ...changes }}
      canEdit={canEdit}
      onEdit={() => {}}
      onRemove={() => {}}
    />
  )

describe('one external reference', () => {
  it('links to the other tool, and only to a web address', () => {
    expect(row()).toContain('href="https://grc.example/7"')
    expect(row({ url: 'javascript:alert(1)' })).not.toContain('href')
    expect(row({ url: '' })).toContain('grc CTL-7')
  })

  it('has buttons only for who can edit', () => {
    expect(row()).not.toContain('<button')
    expect(row({}, true)).toContain('Remove grc CTL-7')
  })
})
