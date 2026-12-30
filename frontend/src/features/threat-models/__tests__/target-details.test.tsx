import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import {
  buildAnalysisTree,
  hasDetails,
  type DetailedTreeNode,
} from '@/features/dfd-editor/components/threat-analysis/hierarchy-utils'
import { TargetDetails } from '../components/analysis/TargetDetails'
import { ThreatCard } from '../components/analysis/ThreatCard'
import { ThreatDetails } from '../components/analysis/ThreatDetails'
import { clientFor, threatModel } from './model-fixtures'
import { makeTarget, makeThreat } from './threat-fixtures'

// A dialog renders into the page itself, which a string of HTML leaves out.
vi.mock('@/components/ui/dialog', () => {
  const Plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>
  return {
    Dialog: Plain,
    DialogContent: Plain,
    DialogDescription: Plain,
    DialogFooter: Plain,
    DialogHeader: Plain,
    DialogTitle: Plain,
  }
})

const tree = buildAnalysisTree({
  blueprints: [{ id: 1, name: 'Main' }],
  components: [
    { id: 5, name: 'Orders', blueprint: 1, zone: 3, parentComponent: null, componentLibraryName: 'AWS RDS' },
  ],
  zones: [{ id: 3, name: 'Private', blueprint: 1, parent: null, zoneType: 'trust', trustLevel: 0 }],
  flows: [
    { id: 8, blueprint: 1, label: '', sourceComponentName: 'API', destComponentName: 'Orders' },
    { id: 9, blueprint: 1, label: 'Save order', sourceComponentName: 'API', destComponentName: 'Orders' },
  ],
  boundaries: [{ id: 2, blueprint: 1, label: 'Edge' }],
  threats: [],
})
const nodeAt = (key: string) => tree.byKey.get(key)!

const render = (element: ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={clientFor(threatModel())}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>
  )
const panel = (key: string, canEdit = true) =>
  render(
    <TargetDetails
      threatModelId="7"
      node={nodeAt(key) as DetailedTreeNode}
      canEdit={canEdit}
      onClose={() => {}}
    />
  )

describe('the details of a component, zone or flow', () => {
  it('is there for components, zones and flows', () => {
    const keys = [...tree.byKey.values()].filter(hasDetails).map(({ key }) => key)
    expect(keys.sort()).toEqual(['component-5', 'flow-8', 'flow-9', 'zone-3'])
  })

  it('has external references and a link for a component only', () => {
    expect(panel('component-5')).toContain('External references')
    expect(panel('component-5')).toContain('Copy link')
    for (const key of ['zone-3', 'flow-9']) {
      expect(panel(key)).toContain('<input')
      expect(panel(key)).not.toContain('External references')
      expect(panel(key)).not.toContain('Copy link')
    }
  })

  it('says a trust level of 0, and which two components a flow joins', () => {
    expect(panel('zone-3')).toContain('Trust level</dt><dd class="min-w-0 break-words">0<')
    expect(panel('flow-9')).toContain('API to Orders')
  })

  it('tells a flow without a name from one with a name', () => {
    expect(nodeAt('flow-8')).toMatchObject({ label: 'API to Orders', flowName: '' })
    expect(nodeAt('flow-9')).toMatchObject({ label: 'Save order', flowName: 'Save order' })
  })

  it('lets a reader change nothing', () => {
    expect(panel('component-5', false)).not.toContain('<input')
    expect(panel('component-5', false)).not.toContain('External references')
  })
})

describe('the details of a threat', () => {
  const threat = makeThreat(1, {
    threatModel: 7,
    vulnerabilities: [{ vulnerabilityId: 'CVE-2026-1', url: '', severity: '', description: '' }],
    threatActorText: 'Former employee',
  })
  const details = (canEdit: boolean) =>
    render(<ThreatDetails threat={threat} canEdit={canEdit} onClose={() => {}} />)

  it('is the form, with references outside it, for who can edit', () => {
    const markup = details(true)
    expect(markup).toContain('T1 Threat 1')
    expect(markup.indexOf('External references')).toBeGreaterThan(markup.indexOf('</form>'))
    expect(markup).toContain('Copy link')
  })

  it('says the same to a reader, who can change nothing', () => {
    const markup = details(false)
    for (const text of ['CVE-2026-1', 'Former employee', 'Copy link']) expect(markup).toContain(text)
    expect(markup).not.toContain('<form')
    expect(markup).not.toContain('Save')
  })

})

describe('an open threat card', () => {
  const card = (values: Parameters<typeof makeThreat>[1], isAtPlace = true) =>
    render(
      <ThreatCard threat={makeThreat(1, values)} canEdit isOpen isAtPlace={isAtPlace} onOpen={() => {}} />
    )

  it('says where the threat is only when that is news', () => {
    const onOne = { targets: [makeTarget('component', 5, 'API')] }
    expect(card(onOne)).not.toContain('On: ')
    expect(card(onOne, false)).toContain('On: API')
    const onTwo = { targets: [...onOne.targets, makeTarget('component', 6, 'Orders')] }
    expect(card(onTwo)).toContain('On: API, Orders')
  })

  it('offers no severity to pick when likelihood and impact decide it', () => {
    expect(card({})).toContain('Severity of T1')
    expect(card({ likelihood: 5, impact: 5, shownSeverity: 'critical' })).not.toContain('Severity of T1')
  })
})
