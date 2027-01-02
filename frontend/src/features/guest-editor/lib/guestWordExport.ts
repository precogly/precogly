import i18n from '@/i18n'
import {
  Document,
  ImageRun,
  Paragraph,
  Table,
  TextRun,
  HeadingLevel,
} from 'docx'
import type { DiagramNode, DiagramEdge } from '@/features/dfd-editor/types'
import { isDataFlowEdge } from '@/features/dfd-editor/types'
import type { GuestThreat, GuestCountermeasure, GuestSystemContext, ThreatStatus } from '../types'
import { CONTROL_STATUS_LABELS } from '@/types/verification'
import { GUEST_THREAT_STATUS_OPTIONS, GUEST_RATING_LEVELS, threatDisplayNumber, countermeasureDisplayNumber } from '../types'
import { STRIDE_CONFIG, ASSUMPTION_TOPICS, FLOW_TYPES } from '@/types/domain'
import type { STRIDECategory } from '@/types/domain'
import { getAuthentication, getFlowType, isAuthenticated } from '@/features/dfd-editor/lib/canvas-defaults'
import { targetLabel } from './guest-model'
import { hiddenTargetsNote } from './guest-targets'
import {
  CONTENT_WIDTH,
  h1,
  h2,
  para,
  spacer,
  pageBreak,
  buildTable,
  downloadDocx,
  slugify,
  createDocumentStyles,
  createNumberingConfig,
  createPageProperties,
} from '@/features/reports/utils/wordHelpers'
import { formatDate } from '@/lib/format'

// ---------------------------------------------------------------------------
// Input data interface
// ---------------------------------------------------------------------------

export interface GuestReportData {
  title: string
  nodes: DiagramNode[]
  edges: DiagramEdge[]
  threats: GuestThreat[]
  countermeasures: GuestCountermeasure[]
  diagramImage?: Uint8Array
  systemContext?: GuestSystemContext
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Map node type strings to human-readable labels. */
function formatNodeType(type: string | undefined): string {
  switch (type) {
    case 'process': return i18n.t('guest-editor:guestWordExport.process')
    case 'datastore': return i18n.t('guest-editor:guestWordExport.dataStore')
    case 'humanActor': return i18n.t('guest-editor:guestWordExport.humanActor')
    case 'systemActor': return i18n.t('guest-editor:guestWordExport.systemActor')
    case 'trustZone': return i18n.t('guest-editor:guestWordExport.trustZone')
    case 'systemScope': return i18n.t('guest-editor:guestWordExport.systemScope')
    case 'stickyNote': return i18n.t('guest-editor:guestWordExport.stickyNote')
    default: return type ?? '-'
  }
}

const ACTOR_TYPE_LABELS: Record<string, string> = {
  get user() {
    return i18n.t('guest-editor:actorTypeLabels.user')
  },
  get power_user() {
    return i18n.t('guest-editor:actorTypeLabels.powerUser')
  },
  get administrator() {
    return i18n.t('guest-editor:actorTypeLabels.administrator')
  },
  get engineer() {
    return i18n.t('guest-editor:actorTypeLabels.engineer')
  },
  get third_party() {
    return i18n.t('guest-editor:actorTypeLabels.thirdParty')
  },
  get customer() {
    return i18n.t('guest-editor:actorTypeLabels.customer')
  },
}

function formatActorType(actorType: string): string {
  return ACTOR_TYPE_LABELS[actorType] ?? actorType
}

/** The name of a node by its id. */
function resolveNodeName(nodeId: string, nodes: DiagramNode[]): string {
  const node = nodes.find((n) => n.id === nodeId)
  if (node) return (node.data as { label?: string }).label ?? node.id
  return nodeId
}

/** What a threat applies to: its targets, the whole system, and what the file names elsewhere. */
function describeThreatTargets(threat: GuestThreat, nodes: DiagramNode[], edges: DiagramEdge[]): string {
  const parts: string[] = []
  if (threat.wholeSystem) parts.push(i18n.t('guest-editor:guestWordExport.wholeSystem'))
  else if (threat.targets.length > 0) parts.push(threat.targets.map((target) => targetLabel(target, nodes, edges)).join(', '))
  const hidden = hiddenTargetsNote(threat.hiddenTargetRefs, threat.hiddenBlueprintTargetCount)
  if (hidden) parts.push(hidden)
  return parts.join('; ') || '-'
}

/** What a control applies to; empty means wherever its threats apply. */
function describeCountermeasureScope(countermeasure: GuestCountermeasure, nodes: DiagramNode[], edges: DiagramEdge[]): string {
  if (countermeasure.targets.length === 0 && countermeasure.hiddenTargetRefs.length === 0) return i18n.t('guest-editor:guestWordExport.whereItsThreatsApply')
  const parts: string[] = []
  if (countermeasure.targets.length > 0) parts.push(countermeasure.targets.map((target) => targetLabel(target, nodes, edges)).join(', '))
  if (countermeasure.hiddenTargetRefs.length > 0) {
    parts.push(i18n.t('guest-editor:guestWordExport.elementsNotOnTheDiagram', { count: countermeasure.hiddenTargetRefs.length }))
  }
  return parts.join('; ')
}

function formatLevel(level: GuestThreat['level']): string {
  return GUEST_RATING_LEVELS.find((option) => option.value === level)?.label ?? i18n.t('guest-editor:guestWordExport.notRated')
}

/** Format a STRIDE category value to its display label. */
function formatStrideCategory(category: STRIDECategory | undefined): string {
  if (!category) return '-'
  return STRIDE_CONFIG[category]?.label ?? category
}

/** Capitalize first letter. */
function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1)
}

/** Format a ThreatStatus to its display label. */
function formatThreatStatus(status: ThreatStatus | undefined): string {
  if (!status) return i18n.t('guest-editor:guestWordExport.open')
  return GUEST_THREAT_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? capitalize(status)
}

// ---------------------------------------------------------------------------
// Section: Diagram Overview
// ---------------------------------------------------------------------------

function buildOverviewSection(data: GuestReportData, sectionNum: number): (Paragraph | Table)[] {
  return [
    h1(i18n.t('guest-editor:guestWordExport.diagramOverview', { sectionNum })),
    spacer(),
    buildTable(
      [4680, 4680],
      [i18n.t('guest-editor:guestWordExport.metric'), i18n.t('guest-editor:guestWordExport.count')],
      [
        [i18n.t('guest-editor:guestWordExport.componentsNodes'), String(data.nodes.filter((n) => n.type !== 'trustZone' && n.type !== 'systemScope').length)],
        [i18n.t('guest-editor:guestWordExport.dataFlowsEdges'), String(data.edges.filter(isDataFlowEdge).length)],
        [i18n.t('common:threats'), String(data.threats.length)],
        [i18n.t('guest-editor:guestWordExport.countermeasures'), String(data.countermeasures.length)],
      ],
    ),
    spacer(),
  ]
}

// ---------------------------------------------------------------------------
// Diagram Image Section (between Overview and Component Inventory)
// ---------------------------------------------------------------------------

/** CONTENT_WIDTH in DXA = 6.5 inches at 1440 DXA/inch. Convert to pixels at 96 DPI. */
const CONTENT_WIDTH_PX = (CONTENT_WIDTH / 1440) * 96 // ≈ 624 px

function buildDiagramImageSection(diagramImage: Uint8Array): (Paragraph | Table)[] {
  // Decode PNG header to read image dimensions (width × height at bytes 16–23)
  const widthBytes = diagramImage.slice(16, 20)
  const heightBytes = diagramImage.slice(20, 24)
  const pngWidth = (widthBytes[0] << 24) | (widthBytes[1] << 16) | (widthBytes[2] << 8) | widthBytes[3]
  const pngHeight = (heightBytes[0] << 24) | (heightBytes[1] << 16) | (heightBytes[2] << 8) | heightBytes[3]

  // The diagram is captured at 2x resolution (IMAGE_SCALE = 2 in export-diagram-image.ts).
  // Use logical (1x) dimensions so the image displays at its intended on-screen size.
  const IMAGE_CAPTURE_SCALE = 2
  const logicalWidth = pngWidth / IMAGE_CAPTURE_SCALE
  const logicalHeight = pngHeight / IMAGE_CAPTURE_SCALE

  // Scale to fit page content width while maintaining aspect ratio
  const scale = CONTENT_WIDTH_PX / logicalWidth
  const displayWidth = Math.round(logicalWidth * scale)
  const displayHeight = Math.round(logicalHeight * scale)

  return [
    h1(i18n.t('guest-editor:guestWordExport.diagram')),
    spacer(),
    new Paragraph({
      children: [
        new ImageRun({
          data: diagramImage,
          transformation: { width: displayWidth, height: displayHeight },
          type: 'png',
        }),
      ],
    }),
    spacer(),
  ]
}

// ---------------------------------------------------------------------------
// Section: System Information
// ---------------------------------------------------------------------------

function buildSystemInfoSection(systemContext: GuestSystemContext, sectionNum: number): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [h1(i18n.t('guest-editor:guestWordExport.systemInformation', { sectionNum })), spacer()]

  if (systemContext.systemInfo.description) {
    children.push(
      h2(i18n.t('guest-editor:guestWordExport.headingDescription', { sectionNum })),
      spacer(),
      para(systemContext.systemInfo.description),
      spacer(),
    )
  }

  children.push(
    h2(i18n.t('guest-editor:guestWordExport.headingCriticality', { sectionNum })),
    spacer(),
    para(capitalize(systemContext.systemInfo.criticality), { bold: true }),
    spacer(),
  )

  return children
}

// ---------------------------------------------------------------------------
// Section: Data Assets
// ---------------------------------------------------------------------------

function buildDataAssetsSection(systemContext: GuestSystemContext, sectionNum: number): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [h1(i18n.t('guest-editor:guestWordExport.dataAssets', { sectionNum })), spacer()]

  if (systemContext.dataAssets.length === 0) {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.noDataAssetsHaveBeenDefined'), { italic: true }),
      spacer(),
    )
    return children
  }

  children.push(
    buildTable(
      [1800, 1560, 2400, 1080, 1080, 1080, 1360],
      [i18n.t('common:name'), i18n.t('guest-editor:guestWordExport.classification'), i18n.t('common:description'), 'C', 'I', 'A', i18n.t('guest-editor:guestWordExport.sensitivity')],
      systemContext.dataAssets.map((asset) => [
        asset.name,
        capitalize(asset.classification),
        asset.description || '-',
        capitalize(asset.confidentiality),
        capitalize(asset.integrity),
        capitalize(asset.availability),
        asset.dataSensitivity.length > 0 ? asset.dataSensitivity.join(', ') : '-',
      ]),
    ),
    spacer(),
  )

  return children
}

// ---------------------------------------------------------------------------
// Section: Assumptions
// ---------------------------------------------------------------------------

function buildAssumptionsSection(systemContext: GuestSystemContext, sectionNum: number): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [h1(i18n.t('guest-editor:guestWordExport.assumptions', { sectionNum })), spacer()]

  if (systemContext.assumptions.length === 0) {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.noAssumptionsHaveBeenDocumented'), { italic: true }),
      spacer(),
    )
    return children
  }

  children.push(
    buildTable(
      [4680, 1800, 2880],
      [i18n.t('common:description'), i18n.t('guest-editor:guestWordExport.validity'), i18n.t('guest-editor:guestWordExport.topic')],
      systemContext.assumptions.map((assumption) => [
        assumption.description,
        capitalize(assumption.validity),
        assumption.topic ? (ASSUMPTION_TOPICS.find((option) => option.value === assumption.topic)?.label ?? assumption.topic) : '-',
      ]),
    ),
    spacer(),
  )

  return children
}

// ---------------------------------------------------------------------------
// Section: Out of Scope
// ---------------------------------------------------------------------------

function buildOutOfScopeSection(systemContext: GuestSystemContext, sectionNum: number): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [h1(i18n.t('guest-editor:guestWordExport.outOfScope', { sectionNum })), spacer()]

  if (systemContext.outOfScopeItems.length === 0) {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.noOutOfScopeItemsHave'), { italic: true }),
      spacer(),
    )
    return children
  }

  children.push(
    buildTable(
      [4680, 4680],
      [i18n.t('guest-editor:guestWordExport.item'), i18n.t('guest-editor:guestWordExport.reason')],
      systemContext.outOfScopeItems.map((item) => [
        item.name,
        item.reason || '-',
      ]),
    ),
    spacer(),
  )

  return children
}

// ---------------------------------------------------------------------------
// Section: Component Inventory
// ---------------------------------------------------------------------------

function buildComponentInventorySection(data: GuestReportData, sectionNum: number): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [h1(i18n.t('guest-editor:guestWordExport.componentInventory', { sectionNum })), spacer()]

  // Group nodes by type, leaving out the container types (trustZone, systemScope)
  const componentNodes = data.nodes.filter(
    (n) => n.type !== 'trustZone' && n.type !== 'systemScope',
  )

  if (componentNodes.length > 0) {
    children.push(
      h2(i18n.t('guest-editor:guestWordExport.headingComponents', { sectionNum })),
      spacer(),
      buildTable(
        [3120, 2160, 4080],
        [i18n.t('common:name'), i18n.t('common:type'), i18n.t('common:description')],
        componentNodes.map((node) => {
          const nodeData = node.data as { label?: string; description?: string; actorType?: string }
          const typeName = formatNodeType(node.type)
          const displayType = node.type === 'humanActor' && nodeData.actorType
            ? `${typeName}\n(${formatActorType(nodeData.actorType)})`
            : typeName
          return [
            nodeData.label ?? '-',
            displayType,
            nodeData.description ?? '-',
          ]
        }),
      ),
      spacer(),
    )
  } else {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.noComponentsHaveBeenAddedTo'), { italic: true }),
      spacer(),
    )
  }

  // Data flows
  const dataFlows = data.edges.filter(isDataFlowEdge)
  if (dataFlows.length > 0) {
    children.push(
      h2(i18n.t('guest-editor:guestWordExport.headingDataFlows', { sectionNum })),
      spacer(),
      buildTable(
        [2400, 1560, 1920, 1920, 1560],
        [i18n.t('common:name'), i18n.t('common:type'), i18n.t('guest-editor:guestWordExport.source'), i18n.t('guest-editor:guestWordExport.destination'), i18n.t('guest-editor:guestWordExport.authentication')],
        dataFlows.map((edge) => {
          const edgeData = edge.data as { label?: string }
          const sourceName = resolveNodeName(edge.source, data.nodes)
          const destName = resolveNodeName(edge.target, data.nodes)
          const flowType = getFlowType(edge.data)
          const authentication = getAuthentication(edge.data)
          const authenticationText = authentication.length === 0
            ? i18n.t('guest-editor:guestWordExport.notRecorded')
            : isAuthenticated(authentication)
              ? i18n.t('guest-editor:guestWordExport.yes', { authentication: authentication.join(', ') })
              : i18n.t('common:no')
          return [
            edgeData?.label || i18n.t('guest-editor:guestWordExport.to', { sourceName, destName }),
            FLOW_TYPES.find((option) => option.value === flowType)?.label ?? flowType,
            sourceName,
            destName,
            authenticationText,
          ]
        }),
      ),
      spacer(),
    )
  }

  return children
}

// ---------------------------------------------------------------------------
// Section 3: Threat Analysis
// ---------------------------------------------------------------------------

function buildThreatAnalysisSection(data: GuestReportData, sectionNum: number): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [h1(i18n.t('guest-editor:guestWordExport.threatAnalysis', { sectionNum })), spacer()]

  if (data.threats.length === 0) {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.noThreatsHaveBeenIdentified'), { italic: true }),
      spacer(),
    )
    return children
  }

  // Summary stats
  const levelCounts: Record<string, number> = {}
  const strideCounts: Record<string, number> = {}
  const statusCounts: Record<string, number> = { open: 0, accept: 0, mitigate: 0, delegate: 0, eliminate: 0 }

  for (const threat of data.threats) {
    levelCounts[threat.level] = (levelCounts[threat.level] ?? 0) + 1
    const threatStatus = threat.status || 'open'
    statusCounts[threatStatus] = (statusCounts[threatStatus] ?? 0) + 1
    if (threat.category) {
      const label = formatStrideCategory(threat.category)
      strideCounts[label] = (strideCounts[label] ?? 0) + 1
    }
  }

  let subSectionNum = 1

  children.push(
    h2(i18n.t('guest-editor:guestWordExport.summary', { sectionNum, subSectionNum })),
    spacer(),
    buildTable(
      [4680, 4680],
      [i18n.t('common:severity'), i18n.t('guest-editor:guestWordExport.count')],
      [
        ...GUEST_RATING_LEVELS.map((option) => [option.label, String(levelCounts[option.value] ?? 0)]),
        [i18n.t('guest-editor:guestWordExport.notRated'), String(levelCounts[''] ?? 0)],
        [i18n.t('guest-editor:guestWordExport.total'), String(data.threats.length)],
      ],
    ),
    spacer(),
  )
  subSectionNum++

  // Status distribution
  children.push(
    h2(i18n.t('guest-editor:guestWordExport.statusDistribution', { sectionNum, subSectionNum })),
    spacer(),
    buildTable(
      [4680, 4680],
      [i18n.t('common:status'), i18n.t('guest-editor:guestWordExport.count')],
      GUEST_THREAT_STATUS_OPTIONS.map((opt) => [
        opt.label,
        String(statusCounts[opt.value] ?? 0),
      ]),
    ),
    spacer(),
  )
  subSectionNum++

  // STRIDE distribution
  if (Object.keys(strideCounts).length > 0) {
    children.push(
      h2(i18n.t('guest-editor:guestWordExport.strideDistribution', { sectionNum, subSectionNum })),
      spacer(),
      buildTable(
        [4680, 4680],
        [i18n.t('guest-editor:guestWordExport.strideCategory'), i18n.t('guest-editor:guestWordExport.count')],
        Object.entries(strideCounts).map(([category, count]) => [category, String(count)]),
      ),
      spacer(),
    )
    subSectionNum++
  }

  // Main threats table with Status and Rationale columns
  children.push(
    h2(i18n.t('guest-editor:guestWordExport.threatDetails', { sectionNum, subSectionNum })),
    spacer(),
    buildTable(
      [720, 1560, 1440, 1080, 840, 840, 1440, 1440],
      [i18n.t('guest-editor:guestWordExport.no'), i18n.t('guest-editor:guestWordExport.threatName'), i18n.t('guest-editor:guestWordExport.appliesTo'), 'STRIDE', i18n.t('common:severity'), i18n.t('common:status'), i18n.t('guest-editor:guestWordExport.rationale'), i18n.t('common:description')],
      data.threats.map((threat) => [
        threatDisplayNumber(threat),
        threat.name,
        describeThreatTargets(threat, data.nodes, data.edges),
        formatStrideCategory(threat.category),
        formatLevel(threat.level),
        formatThreatStatus(threat.status),
        threat.decisionRationale || '-',
        threat.description || '-',
      ]),
    ),
    spacer(),
  )

  return children
}

// ---------------------------------------------------------------------------
// Section 4: Countermeasures
// ---------------------------------------------------------------------------

function buildCountermeasuresSection(data: GuestReportData, sectionNum: number): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [h1(i18n.t('guest-editor:guestWordExport.controls', { sectionNum })), spacer()]

  if (data.countermeasures.length === 0) {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.noControlsHaveBeenDefined'), { italic: true }),
      spacer(),
    )
    return children
  }

  // Summary by control function
  const controlFunctionCounts: Record<string, number> = {}
  for (const cm of data.countermeasures) {
    for (const fn of cm.controlFunction) {
      const label = capitalize(fn)
      controlFunctionCounts[label] = (controlFunctionCounts[label] ?? 0) + 1
    }
  }

  // Summary by control nature
  const controlNatureCounts: Record<string, number> = {}
  for (const cm of data.countermeasures) {
    const label = capitalize(cm.controlNature)
    controlNatureCounts[label] = (controlNatureCounts[label] ?? 0) + 1
  }

  children.push(
    h2(i18n.t('guest-editor:guestWordExport.headingSummaryByFunction', { sectionNum })),
    spacer(),
    buildTable(
      [4680, 4680],
      [i18n.t('guest-editor:guestWordExport.controlFunction'), i18n.t('guest-editor:guestWordExport.count')],
      [
        ...Object.entries(controlFunctionCounts).map(([type, count]) => [type, String(count)]),
      ],
    ),
    spacer(),
    h2(i18n.t('guest-editor:guestWordExport.headingSummaryByNature', { sectionNum })),
    spacer(),
    buildTable(
      [4680, 4680],
      [i18n.t('guest-editor:guestWordExport.controlNature'), i18n.t('guest-editor:guestWordExport.count')],
      [
        ...Object.entries(controlNatureCounts).map(([type, count]) => [type, String(count)]),
        [i18n.t('guest-editor:guestWordExport.totalControls'), String(data.countermeasures.length)],
      ],
    ),
    spacer(),
  )

  // Build a threat lookup map
  const threatMap = new Map(data.threats.map((t) => [t.id, t]))

  // Main countermeasures table
  children.push(
    h2(i18n.t('guest-editor:guestWordExport.headingControlDetails', { sectionNum })),
    spacer(),
    buildTable(
      [600, 1440, 1080, 1200, 1080, 1440, 1200, 1320],
      [i18n.t('guest-editor:guestWordExport.no'), i18n.t('common:control'), i18n.t('common:status'), i18n.t('guest-editor:guestWordExport.controlFunction'), i18n.t('guest-editor:guestWordExport.controlNature'), i18n.t('guest-editor:guestWordExport.mitigates'), i18n.t('guest-editor:guestWordExport.appliesTo'), i18n.t('common:description')],
      data.countermeasures.map((cm) => {
        const mitigated = cm.threatIds
          .map((threatId) => threatMap.get(threatId))
          .filter((threat): threat is GuestThreat => threat !== undefined)
          .map((threat) => `${threatDisplayNumber(threat)} ${threat.name}`)
        return [
          countermeasureDisplayNumber(cm),
          cm.name,
          CONTROL_STATUS_LABELS[cm.status],
          cm.controlFunction.map(capitalize).join(', '),
          capitalize(cm.controlNature),
          mitigated.length > 0 ? mitigated.join('; ') : '-',
          describeCountermeasureScope(cm, data.nodes, data.edges),
          cm.description || '-',
        ]
      }),
    ),
    spacer(),
  )

  return children
}

// ---------------------------------------------------------------------------
// Section 5: Coverage Summary
// ---------------------------------------------------------------------------

function buildCoverageSummarySection(data: GuestReportData, sectionNum: number): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [h1(i18n.t('guest-editor:guestWordExport.coverageSummary', { sectionNum })), spacer()]

  if (data.threats.length === 0) {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.noThreatsHaveBeenIdentifiedCoverage'), { italic: true }),
      spacer(),
    )
    return children
  }

  // Count countermeasures per threat (a countermeasure may mitigate several)
  const countermeasuresByThreat = new Map<string, number>()
  for (const cm of data.countermeasures) {
    for (const threatId of cm.threatIds) {
      countermeasuresByThreat.set(threatId, (countermeasuresByThreat.get(threatId) ?? 0) + 1)
    }
  }

  const rows = data.threats.map((threat) => {
    const cmCount = countermeasuresByThreat.get(threat.id) ?? 0
    const threatStatus = threat.status || 'open'
    // Only "mitigate" threats require countermeasures for coverage
    const needsCoverage = threatStatus === 'mitigate'
    let coveredLabel: string
    if (!needsCoverage) {
      coveredLabel = `N/A (${formatThreatStatus(threatStatus)})`
    } else {
      coveredLabel = cmCount > 0 ? i18n.t('common:yes') : i18n.t('common:no')
    }
    return [
      `${threatDisplayNumber(threat)} ${threat.name}`,
      formatLevel(threat.level),
      formatThreatStatus(threatStatus),
      String(cmCount),
      coveredLabel,
    ]
  })

  // Only count gaps for threats with "mitigate" status
  const mitigateThreats = data.threats.filter((t) => (t.status || 'open') === 'mitigate')
  const gapCount = mitigateThreats.filter((t) => !countermeasuresByThreat.has(t.id)).length

  children.push(
    buildTable(
      [2400, 1200, 1200, 1800, 2760],
      [i18n.t('common:threat'), i18n.t('common:severity'), i18n.t('common:status'), '# Controls', i18n.t('guest-editor:guestWordExport.covered')],
      rows,
    ),
    spacer(),
  )

  if (mitigateThreats.length === 0) {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.noThreatsAreSetToMitigate'), { italic: true }),
      spacer(),
    )
  } else if (gapCount > 0) {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.threatsWithMitigateStatusWithout', { count: gapCount }), { bold: true }),
      spacer(),
    )
  } else {
    children.push(
      para(i18n.t('guest-editor:guestWordExport.allThreatsWithMitigateStatusHave'), { italic: true }),
      spacer(),
    )
  }

  return children
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

export async function exportGuestWordDoc(data: GuestReportData): Promise<void> {
  const systemContext = data.systemContext
  const hasSystemContext = systemContext && (
    systemContext.systemInfo.description ||
    systemContext.dataAssets.length > 0 ||
    systemContext.assumptions.length > 0 ||
    systemContext.outOfScopeItems.length > 0
  )

  // Title page
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun({ text: data.title })],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: i18n.t('guest-editor:guestWordExport.threatModelReportGuest'),
          size: 28,
          color: '444444',
        }),
      ],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: i18n.t('guest-editor:guestWordExport.generated', { date: formatDate(new Date(), 'long') }),
          size: 24,
          color: '888888',
        }),
      ],
    }),
  ]

  // Session metadata on title page
  if (systemContext) {
    if (systemContext.session.facilitator) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: i18n.t('guest-editor:guestWordExport.facilitator', { facilitator: systemContext.session.facilitator }), size: 22, color: '666666' }),
          ],
        }),
      )
    }
    if (systemContext.session.participants.length > 0) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: i18n.t('guest-editor:guestWordExport.participants', { participants: systemContext.session.participants.join(', ') }), size: 22, color: '666666' }),
          ],
        }),
      )
    }
    if (systemContext.session.meetingDate) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: i18n.t('guest-editor:guestWordExport.meetingDate', { meetingDate: systemContext.session.meetingDate }), size: 22, color: '666666' }),
          ],
        }),
      )
    }
  }

  children.push(
    spacer(),
    para(i18n.t('guest-editor:guestWordExport.generatedFromPrecoglyGuestEditor'), { italic: true, size: 20 }),
    pageBreak(),
  )

  // Dynamic section numbering
  let sectionNum = 1

  // 1. Diagram Overview
  children.push(...buildOverviewSection(data, sectionNum++))

  // System Information (if present)
  if (hasSystemContext && systemContext.systemInfo.description) {
    children.push(...buildSystemInfoSection(systemContext, sectionNum++))
  }

  // Data Assets (if present)
  if (hasSystemContext && systemContext.dataAssets.length > 0) {
    children.push(...buildDataAssetsSection(systemContext, sectionNum++))
  }

  // DFD Image
  if (data.diagramImage) {
    children.push(...buildDiagramImageSection(data.diagramImage), pageBreak())
  } else {
    children.push(pageBreak())
  }

  // Component Inventory
  children.push(...buildComponentInventorySection(data, sectionNum++))
  children.push(pageBreak())

  // Threat Analysis
  children.push(...buildThreatAnalysisSection(data, sectionNum++))
  children.push(pageBreak())

  // Countermeasures
  children.push(...buildCountermeasuresSection(data, sectionNum++))
  children.push(pageBreak())

  // Coverage Summary
  children.push(...buildCoverageSummarySection(data, sectionNum++))

  // Assumptions (if present)
  if (hasSystemContext && systemContext.assumptions.length > 0) {
    children.push(pageBreak())
    children.push(...buildAssumptionsSection(systemContext, sectionNum++))
  }

  // Out of Scope (if present)
  if (hasSystemContext && systemContext.outOfScopeItems.length > 0) {
    children.push(pageBreak())
    children.push(...buildOutOfScopeSection(systemContext, sectionNum++))
  }

  const doc = new Document({
    styles: createDocumentStyles(),
    numbering: createNumberingConfig(),
    sections: [
      {
        properties: createPageProperties(),
        children,
      },
    ],
  })

  await downloadDocx(doc, `${slugify(data.title)}-guest-threat-model-report.docx`)
}
