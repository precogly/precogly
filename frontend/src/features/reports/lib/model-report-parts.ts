/** The sections of each type of threat model report. */

import { canBeEncrypted } from '@/features/dfd-editor/lib/canvas-defaults'
import { formatDay } from '@/features/portfolio/lib/figures'
import { REVIEW_KIND_LABELS } from '@/features/portfolio/types/sign-off'
import { THREAT_STATUS_LABELS } from '@/features/risks/types/risk'
import type {
  ModelReport,
  ModelReportType,
  ReportBlueprint,
  ReportControl,
  ReportDiagram,
  ReportFlow,
  ReportThreat,
} from '@/features/reports/types/model-report'
import {
  ASSUMPTION_TOPICS,
  ASSUMPTION_VALIDITY,
  BOUNDARY_TYPES,
  COMPONENT_KINDS,
  FLOW_TYPES,
  METHODOLOGIES,
  ZONE_TYPES,
  type LabeledValue,
} from '@/types/domain'
import { SEVERITIES, SEVERITY_LABELS, type Severity } from '@/types/severity'
import { TRIAGE_STATUSES } from '@/types/triage'
import {
  CONTROL_STATUS_LABELS,
  VERIFICATION_LABELS,
  type ControlStatus,
} from '@/types/verification'
import { table, tablePart, type ReportBlock, type ReportPart } from './blocks'
import { versionLabel } from './version-label'

const labelIn = <Value extends string>(list: readonly LabeledValue<Value>[], value: string) =>
  list.find((entry) => entry.value === value)?.label ?? value

const severityLabel = (severity: string) =>
  SEVERITY_LABELS[severity as Severity] ?? (severity || 'Not rated')

const severityRank = (severity: string) => {
  const rank = SEVERITIES.indexOf(severity as Severity)
  return rank === -1 ? SEVERITIES.length : rank
}

const statusLabel = (threat: ReportThreat) =>
  threat.status
    ? THREAT_STATUS_LABELS[threat.status]
    : (TRIAGE_STATUSES.find((entry) => entry.value === threat.triageStatus)?.label ??
      threat.triageStatus)

const whereOf = (threat: ReportThreat) =>
  [...(threat.wholeSystem ? ['Whole system'] : []), ...threat.targets].join(', ')

const yesNo = (value: boolean | null) => (value === null ? 'Not recorded' : value ? 'Yes' : 'No')

/** Energy, signals and the like carry nothing to encrypt. */
const encryptionOf = (flow: ReportFlow) =>
  canBeEncrypted({ flowType: flow.type }) ? yesNo(flow.encrypted) : 'Not applicable'

const controlLabel = (control: ReportControl) =>
  [control.now?.displayNumber, control.name].filter(Boolean).join(' ')

const verificationOf = (control: ReportControl) => {
  if (!control.now) return 'Deleted since'
  const label = VERIFICATION_LABELS[control.now.verification]
  const from = formatDay(control.now.evidenceFrom)
  return from ? `${label}, evidence from ${from}` : label
}

const everywhere = <Row>(report: ModelReport, rows: (blueprint: ReportBlueprint) => Row[]) =>
  report.blueprints.flatMap(rows)

const openThreats = (report: ModelReport) =>
  report.threats
    .filter((threat) => threat.status !== null && threat.status !== 'mitigated')
    .sort(
      (first, second) =>
        Number(second.status === 'exposed') - Number(first.status === 'exposed') ||
        severityRank(first.severity) - severityRank(second.severity)
    )

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

function summary(report: ModelReport): ReportPart {
  const count = (status: ReportThreat['status']) =>
    report.threats.filter((threat) => threat.status === status).length
  const verified = (verification: string) =>
    report.controls.filter(
      (control) => control.now?.counts && control.now.verification === verification
    ).length
  const bySeverity = [...SEVERITIES, '']
    .map((severity) => {
      const found = report.threats.filter(
        (threat) => threat.status !== null && threat.severity === severity
      ).length
      return found ? `${found} ${severityLabel(severity)}` : ''
    })
    .filter(Boolean)
  const reviews = (report.version?.reviews ?? []).map(
    (review) =>
      `${review.reviewer?.name || review.reviewer?.email}, ${formatDay(review.createdAt)}: ${REVIEW_KIND_LABELS[review.kind]}${review.comment ? `. ${review.comment}` : ''}`
  )
  return {
    title: 'Summary',
    blocks: [
      {
        kind: 'facts',
        facts: [
          ['Portfolio item', report.portfolioItem.name],
          ['Version', versionLabel(report.version)],
          ['Description', report.description],
          [
            'Methodologies',
            report.methodologies.map((name) => labelIn(METHODOLOGIES, name)).join(', '),
          ],
          [
            'Threats',
            `${count('exposed')} exposed · ${count('being-addressed')} being addressed · ${count('mitigated')} mitigated · ${count(null)} set aside`,
          ],
          ['Severity of threats not set aside', bySeverity.join(' · ')],
          [
            `Controls as of ${formatDay(report.generatedAt)}`,
            `${verified('verified')} verified · ${verified('failing')} failing · ${verified('not-checked')} not checked`,
          ],
          ['Reviews', reviews.join('\n')],
        ],
      },
    ],
  }
}

function businessObjectives(report: ModelReport): ReportPart {
  return tablePart(
    'Business objectives',
    ['Objective', 'Description', 'Criticality', 'Owner'],
    report.businessObjectives.map((row) => [
      row.name,
      row.description,
      row.criticality,
      row.owner,
    ]),
    'No business objectives.'
  )
}

function scope(report: ModelReport): ReportPart {
  const blocks: ReportBlock[] = report.blueprints.flatMap((blueprint) =>
    blueprint.scope ? [{ kind: 'text' as const, text: blueprint.scope }] : []
  )
  const outOfScope = everywhere(report, (blueprint) => blueprint.outOfScope)
  if (outOfScope.length) {
    blocks.push(
      table(
        ['Out of scope', 'Reason'],
        outOfScope.map((row) => [row.name, row.reason])
      )
    )
  }
  const related = everywhere(report, (blueprint) => blueprint.relatedModels)
  if (related.length) {
    blocks.push(
      table(
        ['Related model', 'Relationship'],
        related.map((row) => [row.name, row.relationType.replace(/_/g, ' ')])
      )
    )
  }
  if (!blocks.length) blocks.push({ kind: 'text', text: 'No scope is written.' })
  return { title: 'Scope', blocks }
}

/** Each shape and the threats on it, matched by the refId of the shape, else its label. */
function threatsOnShapes(
  canvas: NonNullable<ReportDiagram['canvasData']>,
  blueprint: ReportBlueprint,
  threats: ReportThreat[]
) {
  const names = new Map(
    [
      ...blueprint.components,
      ...blueprint.zones,
      ...blueprint.flows,
      ...blueprint.boundaries,
    ].map((row) => [row.refId, row.name])
  )
  return [...(canvas.nodes ?? []), ...(canvas.edges ?? [])].flatMap(({ data }) => {
    const name = names.get(data?.refId ?? '') ?? data?.label
    if (!name) return []
    const found = threats.filter((threat) => threat.targets.includes(name))
    return found.length
      ? [[name, found.map((threat) => `${threat.displayNumber} ${threat.name}`).join('\n')]]
      : []
  })
}

function diagrams(report: ModelReport): ReportPart {
  const blocks: ReportBlock[] = []
  for (const blueprint of report.blueprints) {
    blueprint.diagrams.forEach((diagram, index) => {
      if (!diagram.canvasData?.nodes?.length) return
      blocks.push({
        kind: 'diagram',
        key: `${blueprint.refId}:${diagram.refId || index}`,
        name: diagram.isPrimary ? `${diagram.name} (primary)` : diagram.name,
        canvasData: diagram.canvasData,
      })
      const rows = threatsOnShapes(diagram.canvasData, blueprint, report.threats)
      if (rows.length) blocks.push(table(['Shape', 'Threats'], rows, `On ${diagram.name}`))
    })
  }
  if (!blocks.length) blocks.push({ kind: 'text', text: 'No diagrams.' })
  if (report.referenceImages.length) {
    blocks.push(
      table(
        ['Reference image', 'Description'],
        report.referenceImages.map((image) => [image.filename, image.description]),
        `Reference images as of ${formatDay(report.generatedAt)}`
      )
    )
  }
  return { title: 'Diagrams', blocks }
}

function boundaryRows(report: ModelReport) {
  return everywhere(report, (blueprint) => blueprint.boundaries).map((boundary) => [
    boundary.name,
    labelIn(BOUNDARY_TYPES, boundary.type),
    boundary.zones.join(', '),
    boundary.authentication.join(', ') || 'Not recorded',
    boundary.authorization.join(', ') || 'Not recorded',
    [
      boundary.dataValidation && 'Data validation',
      boundary.logging && 'Logging',
      boundary.monitoring && 'Monitoring',
      boundary.rateLimit && `Rate limit: ${boundary.rateLimit}`,
    ]
      .filter(Boolean)
      .join(', '),
  ])
}

const BOUNDARY_COLUMNS = [
  'Boundary',
  'Type',
  'Between',
  'Authentication',
  'Authorization',
  'Other',
]

const boundaries = (report: ModelReport) =>
  tablePart('Boundaries', BOUNDARY_COLUMNS, boundaryRows(report), 'No boundaries.')

function architecture(report: ModelReport): ReportPart[] {
  return [
    tablePart(
      'Zones',
      ['Zone', 'Type', 'Trust level', 'Description'],
      everywhere(report, (blueprint) => blueprint.zones).map((zone) => [
        zone.name,
        labelIn(ZONE_TYPES, zone.type),
        String(zone.trustLevel ?? ''),
        zone.description,
      ]),
      'No zones.'
    ),
    boundaries(report),
    tablePart(
      'Components',
      ['Component', 'Kind', 'Technology', 'Zone', 'Data stored', 'Description'],
      everywhere(report, (blueprint) => blueprint.components).map((component) => [
        component.name,
        labelIn(COMPONENT_KINDS, component.kind),
        [component.vendor, component.componentType].filter(Boolean).join(' '),
        component.zone,
        component.stores.join(', '),
        component.description,
      ]),
      'No components.'
    ),
    tablePart(
      'Flows',
      ['Flow', 'Type', 'From and to', 'Protocols', 'Encrypted', 'Authentication', 'Data'],
      everywhere(report, (blueprint) => blueprint.flows).map((flow) => [
        flow.name,
        labelIn(FLOW_TYPES, flow.type),
        `${flow.source} ${flow.bidirectional ? '↔' : '→'} ${flow.destination}`,
        [flow.protocols.join(', '), flow.port].filter(Boolean).join(':'),
        encryptionOf(flow),
        flow.authentication.join(', ') || 'Not recorded',
        flow.data.join(', '),
      ]),
      'No flows.'
    ),
    tablePart(
      'Data assets',
      ['Data', 'Classification', 'Regulations', 'C / I / A', 'Stored in', 'Description'],
      everywhere(report, (blueprint) => blueprint.dataAssets).map((asset) => [
        asset.name,
        asset.classification,
        asset.regulations.join(', '),
        [asset.confidentiality, asset.integrity, asset.availability].filter(Boolean).join(' / '),
        asset.storedIn
          .map((row) => `${row.component} (encrypted: ${yesNo(row.encrypted).toLowerCase()})`)
          .join('\n'),
        asset.description,
      ]),
      'No data assets.'
    ),
  ]
}

function threatPart(title: string, report: ModelReport, threats: ReportThreat[]): ReportPart {
  const controls = new Map(report.controls.map((control) => [control.refId, control]))
  const blocks: ReportBlock[] = [
    threats.length
      ? table(
          ['Threat', 'Where', 'Severity', 'Status', 'Controls', 'Details'],
          threats.map((threat) => [
            `${threat.displayNumber} ${threat.name}`,
            whereOf(threat),
            severityLabel(threat.severity),
            statusLabel(threat),
            threat.controls
              .flatMap((ref) => controls.get(ref) ?? [])
              .map(controlLabel)
              .join('\n'),
            [
              threat.description,
              threat.taxonomies.map((row) => `${row.taxonomy} ${row.id}`.trim()).join(', '),
              threat.likelihood && `Likelihood: ${threat.likelihood}`,
              threat.impact && `Impact: ${threat.impact}`,
              threat.impactDescription,
              threat.actor && `Attacker: ${threat.actor}`,
              threat.intent && `Intent: ${threat.intent}`,
              threat.accessLevel && `Access: ${threat.accessLevel}`,
              threat.dataAtStake.length && `Data at stake: ${threat.dataAtStake.join(', ')}`,
              threat.businessObjectives.length &&
                `Objectives: ${threat.businessObjectives.join(', ')}`,
            ]
              .filter(Boolean)
              .join('\n'),
          ])
        )
      : { kind: 'text', text: 'No threats.' },
  ]
  const vulnerabilities = threats.flatMap((threat) =>
    threat.vulnerabilities.map((row) => [
      threat.displayNumber,
      row.id,
      row.description,
      row.url ? { links: [{ url: row.url }] } : '',
    ])
  )
  if (vulnerabilities.length) {
    blocks.push(
      table(['Threat', 'Vulnerability', 'Description', 'Link'], vulnerabilities, 'Vulnerabilities')
    )
  }
  return { title, blocks }
}

function setAside(report: ModelReport): ReportPart {
  return tablePart(
    'Threats set aside',
    ['Threat', 'Severity', 'Decision', 'Reason'],
    report.threats
      .filter((threat) => threat.status === null)
      .map((threat) => [
        `${threat.displayNumber} ${threat.name}`,
        severityLabel(threat.severity),
        statusLabel(threat),
        threat.decisionRationale,
      ]),
    'No threats are set aside.'
  )
}

function controls(report: ModelReport): ReportPart {
  const threatNumbers = new Map(
    report.threats.map((threat) => [threat.refId, threat.displayNumber])
  )
  const asOf = `as of ${formatDay(report.generatedAt)}`
  return tablePart(
    'Controls',
    [
      'Control',
      'Implementation status',
      `Verification ${asOf}`,
      'Owner',
      'Threats',
      'Description',
      'External references',
    ],
    report.controls.map((control) => [
      controlLabel(control),
      CONTROL_STATUS_LABELS[control.status as ControlStatus] ?? control.status,
      verificationOf(control),
      control.owner,
      control.threats.flatMap((ref) => threatNumbers.get(ref) ?? []).join(', '),
      control.description,
      control.externalReferences.length
        ? {
            links: control.externalReferences.map(({ label, url }) => ({
              label: label === url ? '' : label,
              url,
            })),
          }
        : '',
    ]),
    'No controls.'
  )
}

function requirements(report: ModelReport): ReportPart {
  return tablePart(
    'Requirements',
    ['Requirement', 'Priority', 'Description', 'Acceptance criteria'],
    report.requirements.map((row) => [
      row.name,
      row.priority,
      row.description,
      row.acceptanceCriteria.join('\n'),
    ]),
    'No requirements.'
  )
}

const stepsText = (steps: string[]) =>
  steps.map((step, index) => `${index + 1}. ${step}`).join('\n')

function cases(report: ModelReport): ReportPart[] {
  return [
    tablePart(
      'Use cases',
      ['Use case', 'Description', 'Steps'],
      report.useCases.map((row) => [row.name, row.description, stepsText(row.steps)]),
      'No use cases.'
    ),
    tablePart(
      'Abuse cases',
      ['Abuse case', 'Targets', 'Description', 'Steps'],
      report.abuseCases.map((row) => [
        row.name,
        row.targets.join(', '),
        row.description,
        stepsText(row.steps),
      ]),
      'No abuse cases.'
    ),
  ]
}

function assumptions(report: ModelReport): ReportPart {
  return tablePart(
    'Assumptions',
    ['Assumption', 'Validity', 'Topic', 'Impact if wrong', 'Owner', 'Components'],
    everywhere(report, (blueprint) => blueprint.assumptions).map((row) => [
      row.description,
      labelIn(ASSUMPTION_VALIDITY, row.validity),
      labelIn(ASSUMPTION_TOPICS, row.topic),
      row.impact,
      row.owner,
      row.components.join(', '),
    ]),
    'No assumptions.'
  )
}

/** Flows that start at a person or system outside. */
function entryPoints(report: ModelReport): ReportPart {
  const outside = new Set(
    everywhere(report, (blueprint) => blueprint.components)
      .filter((component) => component.kind === 'actor' || component.category.startsWith('external'))
      .map((component) => component.name)
  )
  return tablePart(
    'Entry points',
    ['From', 'To', 'Flow', 'Protocols', 'Encrypted', 'Authentication'],
    everywhere(report, (blueprint) => blueprint.flows)
      .filter(
        (flow) => outside.has(flow.source) || (flow.bidirectional && outside.has(flow.destination))
      )
      .map((flow) => {
        const [from, to] = outside.has(flow.source)
          ? [flow.source, flow.destination]
          : [flow.destination, flow.source]
        return [
          from,
          to,
          flow.name,
          flow.protocols.join(', '),
          encryptionOf(flow),
          flow.authentication.join(', ') || 'Not recorded',
        ]
      }),
    'No flows come from outside.'
  )
}

function exposed(report: ModelReport): ReportPart {
  const kinds = new Map<string, string>([['Whole system', 'System']])
  for (const blueprint of report.blueprints) {
    blueprint.components.forEach((row) => kinds.set(row.name, 'Component'))
    blueprint.flows.forEach((row) => kinds.set(row.name, 'Flow'))
    blueprint.zones.forEach((row) => kinds.set(row.name, 'Zone'))
    blueprint.boundaries.forEach((row) => kinds.set(row.name, 'Boundary'))
  }
  const found = new Map<string, ReportThreat[]>()
  for (const threat of report.threats) {
    if (threat.status !== 'exposed') continue
    const targets = threat.wholeSystem ? ['Whole system', ...threat.targets] : threat.targets
    targets.forEach((target) => found.set(target, [...(found.get(target) ?? []), threat]))
  }
  const worst = (threats: ReportThreat[]) =>
    Math.min(...threats.map((threat) => severityRank(threat.severity)))
  return tablePart(
    'Exposed components and flows',
    ['Name', 'Kind', 'Highest severity', 'Exposed threats'],
    [...found]
      .sort(([, first], [, second]) => worst(first) - worst(second))
      .map(([name, threats]) => [
        name,
        kinds.get(name) ?? '',
        severityLabel(SEVERITIES[worst(threats)] ?? ''),
        threats.map((threat) => `${threat.displayNumber} ${threat.name}`).join('\n'),
      ]),
    'Nothing is exposed.'
  )
}

const PARTS: Record<ModelReportType, (report: ModelReport) => ReportPart[]> = {
  executive: (report) => [
    summary(report),
    businessObjectives(report),
    scope(report),
    threatPart(
      'Exposed threats',
      report,
      openThreats(report).filter((threat) => threat.status === 'exposed')
    ),
    assumptions(report),
  ],
  technical: (report) => [
    scope(report),
    diagrams(report),
    ...architecture(report),
    threatPart(
      'Threats',
      report,
      report.threats.filter((threat) => threat.status !== null)
    ),
    setAside(report),
    controls(report),
    requirements(report),
    ...cases(report),
    assumptions(report),
  ],
  full: (report) => [
    summary(report),
    businessObjectives(report),
    ...PARTS.technical(report),
  ],
  pentest: (report) => [
    scope(report),
    entryPoints(report),
    exposed(report),
    boundaries(report),
    threatPart('Open threats', report, openThreats(report)),
    assumptions(report),
  ],
}

export const modelReportParts = (report: ModelReport, type: ModelReportType) =>
  PARTS[type](report)
