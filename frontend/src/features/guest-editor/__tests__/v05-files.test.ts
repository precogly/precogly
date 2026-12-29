/**
 * People have threat models that only exist as files of the 0.5.0 guest editor, so
 * those must keep opening with nothing lost.
 *
 * `v05-every-field.cdx.json` was written by the code of the v0.5.0 tag, from a model
 * that uses every kind of node, zone, flow, threat level, decision and control it
 * had. `v05-every-field.read-by-v05.json` is what v0.5.0 itself read back from it.
 * Neither can be made again with today's code: don't regenerate them.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildGuestDocument, deserializeCycloneDxToGuest } from '../lib/cyclonedx-guest'
import { OLDER_DRAFT_WARNING } from '../lib/draft-upgrade'

type GuestModel = ReturnType<typeof deserializeCycloneDxToGuest>
type Fields = Record<string, unknown>

const read = (name: string) => readFileSync(resolve(__dirname, 'fixtures', name), 'utf8')

const pick = (source: object, names: string[]): Fields =>
  Object.fromEntries(names.map((name) => [name, (source as Fields)[name]]))

/** Everything a person entered or placed, by name or id, so order doesn't count. */
function contentOf(model: GuestModel) {
  const threatNames = new Map(model.threats.map((threat) => [threat.id, threat.name]))
  const { systemContext, documentState } = model
  const content = {
    title: model.title,
    notation: model.notationStyle,
    nodes: Object.fromEntries(
      model.nodes.map((node) => [
        node.id,
        pick(node, ['type', 'position', 'parentId', 'style', 'width', 'height', 'zIndex', 'data']),
      ])
    ),
    edges: Object.fromEntries(
      model.edges.map((edge) => [
        edge.id,
        pick(edge, ['type', 'source', 'target', 'sourceHandle', 'targetHandle', 'data']),
      ])
    ),
    threats: Object.fromEntries(
      model.threats.map((threat) => [
        threat.name,
        pick(threat, ['number', 'description', 'level', 'category', 'status', 'decisionRationale', 'targets', 'wholeSystem', 'hiddenTargetRefs']),
      ])
    ),
    controls: Object.fromEntries(
      model.countermeasures.map((control) => [
        control.name,
        {
          ...pick(control, ['number', 'description', 'status', 'controlFunction', 'controlNature', 'targets', 'hiddenTargetRefs']),
          threats: control.threatIds.map((id) => threatNames.get(id)).sort(),
        },
      ])
    ),
    session: systemContext.session,
    systemInfo: systemContext.systemInfo,
    dataAssets: systemContext.dataAssets.map((asset) =>
      pick(asset, ['name', 'description', 'classification', 'confidentiality', 'integrity', 'availability', 'complianceTags', 'dataSensitivity'])
    ),
    assumptions: systemContext.assumptions.map((assumption) =>
      pick(assumption, ['description', 'validity', 'topic'])
    ),
    outOfScope: systemContext.outOfScopeItems.map((item) => pick(item, ['name', 'reason'])),
    counters: [documentState.nextThreatNumber, documentState.nextCountermeasureNumber],
    serial: documentState.serialNumber,
  }
  // As JSON, where a field without a value is not there.
  return JSON.parse(JSON.stringify(content)) as typeof content
}

/** What v0.5.0 read, with the changes 0.6 makes on purpose. */
function expectedContent() {
  const expected = JSON.parse(read('v05-every-field.read-by-v05.json'))
  delete expected.warnings
  for (const element of [...Object.values(expected.nodes), ...Object.values(expected.edges)] as { data: Fields }[]) {
    // CycloneDX renamed `bom-ref`.
    const { bomRef, ...data } = element.data
    element.data = bomRef === undefined ? data : { ...data, refId: bomRef }
  }
  for (const threat of Object.values(expected.threats) as Fields[]) {
    if (threat.level === 'info') threat.level = 'negligible'
  }
  for (const control of Object.values(expected.controls) as (Fields & { threats: string[] })[]) {
    // Controls had no status.
    control.status ??= 'recommended'
    control.threats.sort()
  }
  return expected
}

describe('a file with everything the 0.5.0 guest editor could write', () => {
  it('has a lot in it', () => {
    const expected = expectedContent()
    expect(Object.keys(expected.nodes)).toHaveLength(67)
    expect(Object.keys(expected.edges)).toHaveLength(11)
    expect(Object.keys(expected.threats)).toHaveLength(25)
    expect(Object.keys(expected.controls)).toHaveLength(6)
  })

  it('opens with nothing lost, and says it was converted', () => {
    const loaded = deserializeCycloneDxToGuest(read('v05-every-field.cdx.json'))
    expect(contentOf(loaded)).toEqual(expectedContent())
    expect(loaded.warnings).toEqual([OLDER_DRAFT_WARNING])
  })

  it('is the same after saving and opening it again, without the notice', () => {
    const loaded = deserializeCycloneDxToGuest(read('v05-every-field.cdx.json'))
    const reopened = deserializeCycloneDxToGuest(buildGuestDocument(loaded).json)
    expect(contentOf(reopened)).toEqual(expectedContent())
    expect(reopened.warnings).toEqual([])
  })
})
