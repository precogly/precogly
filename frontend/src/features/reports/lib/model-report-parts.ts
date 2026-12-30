/** The sections of each type of threat model report. */

import i18n from '@/i18n'
import { canBeEncrypted } from '@/features/dfd-editor/lib/canvas-defaults'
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
import { formatDate } from '@/lib/format'
import { table, tablePart, type ReportBlock, type ReportPart } from './blocks'
import { versionLabel } from './version-label'

const RELATION_LABELS: Record<string, string> = {
  get 'related-to'() {
    return i18n.t('reports:relationLabels.relatedTo')
  },
  get 'depends-on'() {
    return i18n.t('reports:relationLabels.dependsOn')
  },
  get 'superseded-by'() {
    return i18n.t('reports:relationLabels.supersededBy')
  },
}

const labelIn = <Value extends string>(list: readonly LabeledValue<Value>[], value: string) =>
  list.find((entry) => entry.value === value)?.label ?? value

const severityLabel = (severity: string) =>
  SEVERITY_LABELS[severity as Severity] ?? (severity || i18n.t('reports:modelReportParts.notRated'))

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
  [...(threat.wholeSystem ? [i18n.t('reports:modelReportParts.wholeSystem')] : []), ...threat.targets].join(', ')

const yesNo = (value: boolean | null) => (value === null ? i18n.t('reports:modelReportParts.notRecorded') : value ? i18n.t('common:yes') : i18n.t('common:no'))

/** Energy, signals and the like carry nothing to encrypt. */
const encryptionOf = (flow: ReportFlow) =>
  canBeEncrypted({ flowType: flow.type }) ? yesNo(flow.encrypted) : i18n.t('reports:modelReportParts.notApplicable')

const controlLabel = (control: ReportControl) =>
  [control.now?.displayNumber, control.name].filter(Boolean).join(' ')

const verificationOf = (control: ReportControl) => {
  if (!control.now) return i18n.t('reports:modelReportParts.deletedSince')
  const label = VERIFICATION_LABELS[control.now.verification]
  const from = formatDate(control.now.evidenceFrom)
  return from ? i18n.t('reports:modelReportParts.evidenceFrom', { label, from }) : label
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
      `${review.reviewer?.name || review.reviewer?.email}, ${formatDate(review.createdAt)}: ${REVIEW_KIND_LABELS[review.kind]}${review.comment ? `. ${review.comment}` : ''}`
  )
  return {
    title: i18n.t('reports:modelReportParts.summary'),
    blocks: [
      {
        kind: 'facts',
        facts: [
          [i18n.t('reports:modelReportParts.portfolioItem'), report.portfolioItem.name],
          [i18n.t('reports:modelReportParts.version'), versionLabel(report.version)],
          [i18n.t('common:description'), report.description],
          [
            i18n.t('reports:modelReportParts.methodologies'),
            report.methodologies.map((name) => labelIn(METHODOLOGIES, name)).join(', '),
          ],
          [
            i18n.t('common:threats'),
            i18n.t('reports:modelReportParts.exposedBeingAddressedMitigatedSet', { exposed: count('exposed'), beingAddressed: count('being-addressed'), mitigated: count('mitigated'), count: count(null) }),
          ],
          [i18n.t('reports:modelReportParts.severityOfThreatsNotSetAside'), bySeverity.join(' · ')],
          [
            i18n.t('reports:modelReportParts.controlsAsOf', { date: formatDate(report.generatedAt) }),
            i18n.t('reports:modelReportParts.verifiedFailingNotChecked', { verified: verified('verified'), failing: verified('failing'), notChecked: verified('not-checked') }),
          ],
          [i18n.t('reports:modelReportParts.reviews'), reviews.join('\n')],
        ],
      },
    ],
  }
}

function businessObjectives(report: ModelReport): ReportPart {
  return tablePart(
    i18n.t('reports:modelReportParts.businessObjectives'),
    [i18n.t('reports:modelReportParts.objective'), i18n.t('common:description'), i18n.t('reports:modelReportParts.criticality'), i18n.t('common:owner')],
    report.businessObjectives.map((row) => [
      row.name,
      row.description,
      row.criticality,
      row.owner,
    ]),
    i18n.t('reports:modelReportParts.noBusinessObjectives')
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
        [i18n.t('reports:modelReportParts.outOfScope'), i18n.t('reports:modelReportParts.reason')],
        outOfScope.map((row) => [row.name, row.reason])
      )
    )
  }
  const related = everywhere(report, (blueprint) => blueprint.relatedModels)
  if (related.length) {
    blocks.push(
      table(
        [i18n.t('reports:modelReportParts.relatedModel'), i18n.t('reports:modelReportParts.relationship')],
        related.map((row) => [row.name, RELATION_LABELS[row.relationType] ?? row.relationType])
      )
    )
  }
  if (!blocks.length) blocks.push({ kind: 'text', text: i18n.t('reports:modelReportParts.noScopeIsWritten') })
  return { title: i18n.t('reports:modelReportParts.scope'), blocks }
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
        name: diagram.isPrimary ? i18n.t('reports:modelReportParts.primary', { name: diagram.name }) : diagram.name,
        canvasData: diagram.canvasData,
      })
      const rows = threatsOnShapes(diagram.canvasData, blueprint, report.threats)
      if (rows.length) blocks.push(table([i18n.t('reports:modelReportParts.shape'), i18n.t('common:threats')], rows, i18n.t('reports:modelReportParts.on', { name: diagram.name })))
    })
  }
  if (!blocks.length) blocks.push({ kind: 'text', text: i18n.t('reports:modelReportParts.noDiagrams') })
  if (report.referenceImages.length) {
    blocks.push(
      table(
        [i18n.t('reports:modelReportParts.referenceImage'), i18n.t('common:description')],
        report.referenceImages.map((image) => [image.filename, image.description]),
        i18n.t('reports:modelReportParts.referenceImagesAsOf', { date: formatDate(report.generatedAt) })
      )
    )
  }
  return { title: i18n.t('reports:modelReportParts.diagrams'), blocks }
}

function boundaryRows(report: ModelReport) {
  return everywhere(report, (blueprint) => blueprint.boundaries).map((boundary) => [
    boundary.name,
    labelIn(BOUNDARY_TYPES, boundary.type),
    boundary.zones.join(', '),
    boundary.authentication.join(', ') || i18n.t('reports:modelReportParts.notRecorded'),
    boundary.authorization.join(', ') || i18n.t('reports:modelReportParts.notRecorded'),
    [
      boundary.dataValidation && i18n.t('reports:modelReportParts.dataValidation'),
      boundary.logging && i18n.t('reports:modelReportParts.logging'),
      boundary.monitoring && i18n.t('reports:modelReportParts.monitoring'),
      boundary.rateLimit && i18n.t('reports:modelReportParts.rateLimit', { rateLimit: boundary.rateLimit }),
    ]
      .filter(Boolean)
      .join(', '),
  ])
}

const boundaryColumns = () => [
  i18n.t('reports:boundaryColumns.boundary'),
  i18n.t('reports:boundaryColumns.type'),
  i18n.t('reports:boundaryColumns.between'),
  i18n.t('reports:boundaryColumns.authentication'),
  i18n.t('reports:boundaryColumns.authorization'),
  i18n.t('reports:boundaryColumns.other'),
]

const boundaries = (report: ModelReport) =>
  tablePart(i18n.t('reports:modelReportParts.boundaries'), boundaryColumns(), boundaryRows(report), i18n.t('reports:modelReportParts.noBoundaries'))

function architecture(report: ModelReport): ReportPart[] {
  return [
    tablePart(
      i18n.t('reports:modelReportParts.zones'),
      [i18n.t('reports:modelReportParts.zone'), i18n.t('common:type'), i18n.t('reports:modelReportParts.trustLevel'), i18n.t('common:description')],
      everywhere(report, (blueprint) => blueprint.zones).map((zone) => [
        zone.name,
        labelIn(ZONE_TYPES, zone.type),
        String(zone.trustLevel ?? ''),
        zone.description,
      ]),
      i18n.t('reports:modelReportParts.noZones')
    ),
    boundaries(report),
    tablePart(
      i18n.t('common:components'),
      [i18n.t('common:component'), i18n.t('reports:modelReportParts.kind'), i18n.t('reports:modelReportParts.technology'), i18n.t('reports:modelReportParts.zone'), i18n.t('reports:modelReportParts.dataStored'), i18n.t('common:description')],
      everywhere(report, (blueprint) => blueprint.components).map((component) => [
        component.name,
        labelIn(COMPONENT_KINDS, component.kind),
        [component.vendor, component.componentType].filter(Boolean).join(' '),
        component.zone,
        component.stores.join(', '),
        component.description,
      ]),
      i18n.t('reports:modelReportParts.noComponents')
    ),
    tablePart(
      i18n.t('reports:modelReportParts.flows'),
      [i18n.t('reports:modelReportParts.flow'), i18n.t('common:type'), i18n.t('reports:modelReportParts.fromAndTo'), i18n.t('reports:modelReportParts.protocols'), i18n.t('reports:modelReportParts.encrypted'), i18n.t('reports:modelReportParts.authentication'), i18n.t('reports:modelReportParts.data')],
      everywhere(report, (blueprint) => blueprint.flows).map((flow) => [
        flow.name,
        labelIn(FLOW_TYPES, flow.type),
        `${flow.source} ${flow.bidirectional ? '↔' : '→'} ${flow.destination}`,
        [flow.protocols.join(', '), flow.port].filter(Boolean).join(':'),
        encryptionOf(flow),
        flow.authentication.join(', ') || i18n.t('reports:modelReportParts.notRecorded'),
        flow.data.join(', '),
      ]),
      i18n.t('reports:modelReportParts.noFlows')
    ),
    tablePart(
      i18n.t('reports:modelReportParts.dataAssets'),
      [i18n.t('reports:modelReportParts.data'), i18n.t('reports:modelReportParts.classification'), i18n.t('reports:modelReportParts.regulations'), 'C / I / A', i18n.t('reports:modelReportParts.storedIn'), i18n.t('common:description')],
      everywhere(report, (blueprint) => blueprint.dataAssets).map((asset) => [
        asset.name,
        asset.classification,
        asset.regulations.join(', '),
        [asset.confidentiality, asset.integrity, asset.availability].filter(Boolean).join(' / '),
        asset.storedIn
          .map((row) => i18n.t('reports:modelReportParts.componentEncrypted', { component: row.component, yesNo: yesNo(row.encrypted).toLowerCase() }))
          .join('\n'),
        asset.description,
      ]),
      i18n.t('reports:modelReportParts.noDataAssets')
    ),
  ]
}

function threatPart(title: string, report: ModelReport, threats: ReportThreat[]): ReportPart {
  const controls = new Map(report.controls.map((control) => [control.refId, control]))
  const blocks: ReportBlock[] = [
    threats.length
      ? table(
          [i18n.t('common:threat'), i18n.t('reports:modelReportParts.where'), i18n.t('common:severity'), i18n.t('common:status'), i18n.t('common:controls'), i18n.t('common:details')],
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
              threat.likelihood && i18n.t('reports:modelReportParts.likelihood', { likelihood: threat.likelihood }),
              threat.impact && i18n.t('reports:modelReportParts.impact', { impact: threat.impact }),
              threat.impactDescription,
              threat.actor && i18n.t('reports:modelReportParts.attacker', { actor: threat.actor }),
              threat.intent && i18n.t('reports:modelReportParts.intent', { intent: threat.intent }),
              threat.accessLevel && i18n.t('reports:modelReportParts.access', { accessLevel: threat.accessLevel }),
              threat.dataAtStake.length && i18n.t('reports:modelReportParts.dataAtStake', { dataAtStake: threat.dataAtStake.join(', ') }),
              threat.businessObjectives.length &&
                i18n.t('reports:modelReportParts.objectives', { businessObjectives: threat.businessObjectives.join(', ') }),
            ]
              .filter(Boolean)
              .join('\n'),
          ])
        )
      : { kind: 'text', text: i18n.t('reports:modelReportParts.noThreats') },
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
      table([i18n.t('common:threat'), i18n.t('reports:modelReportParts.vulnerability'), i18n.t('common:description'), i18n.t('reports:modelReportParts.link')], vulnerabilities, i18n.t('reports:modelReportParts.vulnerabilities'))
    )
  }
  return { title, blocks }
}

function setAside(report: ModelReport): ReportPart {
  return tablePart(
    i18n.t('reports:modelReportParts.threatsSetAside'),
    [i18n.t('common:threat'), i18n.t('common:severity'), i18n.t('reports:modelReportParts.decision'), i18n.t('reports:modelReportParts.reason')],
    report.threats
      .filter((threat) => threat.status === null)
      .map((threat) => [
        `${threat.displayNumber} ${threat.name}`,
        severityLabel(threat.severity),
        statusLabel(threat),
        threat.decisionRationale,
      ]),
    i18n.t('reports:modelReportParts.noThreatsAreSetAside')
  )
}

function controls(report: ModelReport): ReportPart {
  const threatNumbers = new Map(
    report.threats.map((threat) => [threat.refId, threat.displayNumber])
  )
  const asOf = i18n.t('reports:modelReportParts.asOf', { date: formatDate(report.generatedAt) })
  return tablePart(
    i18n.t('common:controls'),
    [
      i18n.t('common:control'),
      i18n.t('reports:modelReportParts.implementationStatus'),
      i18n.t('reports:modelReportParts.verification', { asOf }),
      i18n.t('common:owner'),
      i18n.t('common:threats'),
      i18n.t('common:description'),
      i18n.t('reports:modelReportParts.externalReferences'),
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
    i18n.t('reports:modelReportParts.noControls')
  )
}

function requirements(report: ModelReport): ReportPart {
  return tablePart(
    i18n.t('reports:modelReportParts.requirements'),
    [i18n.t('reports:modelReportParts.requirement'), i18n.t('common:priority'), i18n.t('common:description'), i18n.t('reports:modelReportParts.acceptanceCriteria')],
    report.requirements.map((row) => [
      row.name,
      row.priority,
      row.description,
      row.acceptanceCriteria.join('\n'),
    ]),
    i18n.t('reports:modelReportParts.noRequirements')
  )
}

const stepsText = (steps: string[]) =>
  steps.map((step, index) => `${index + 1}. ${step}`).join('\n')

function cases(report: ModelReport): ReportPart[] {
  return [
    tablePart(
      i18n.t('reports:modelReportParts.useCases'),
      [i18n.t('reports:modelReportParts.useCase'), i18n.t('common:description'), i18n.t('reports:modelReportParts.steps')],
      report.useCases.map((row) => [row.name, row.description, stepsText(row.steps)]),
      i18n.t('reports:modelReportParts.noUseCases')
    ),
    tablePart(
      i18n.t('reports:modelReportParts.abuseCases'),
      [i18n.t('reports:modelReportParts.abuseCase'), i18n.t('reports:modelReportParts.targets'), i18n.t('common:description'), i18n.t('reports:modelReportParts.steps')],
      report.abuseCases.map((row) => [
        row.name,
        row.targets.join(', '),
        row.description,
        stepsText(row.steps),
      ]),
      i18n.t('reports:modelReportParts.noAbuseCases')
    ),
  ]
}

function assumptions(report: ModelReport): ReportPart {
  return tablePart(
    i18n.t('reports:modelReportParts.assumptions'),
    [i18n.t('reports:modelReportParts.assumption'), i18n.t('reports:modelReportParts.validity'), i18n.t('reports:modelReportParts.topic'), i18n.t('reports:modelReportParts.impactIfWrong'), i18n.t('common:owner'), i18n.t('common:components')],
    everywhere(report, (blueprint) => blueprint.assumptions).map((row) => [
      row.description,
      labelIn(ASSUMPTION_VALIDITY, row.validity),
      labelIn(ASSUMPTION_TOPICS, row.topic),
      row.impact,
      row.owner,
      row.components.join(', '),
    ]),
    i18n.t('reports:modelReportParts.noAssumptions')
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
    i18n.t('reports:modelReportParts.entryPoints'),
    [i18n.t('reports:modelReportParts.from'), i18n.t('reports:modelReportParts.to'), i18n.t('reports:modelReportParts.flow'), i18n.t('reports:modelReportParts.protocols'), i18n.t('reports:modelReportParts.encrypted'), i18n.t('reports:modelReportParts.authentication')],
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
          flow.authentication.join(', ') || i18n.t('reports:modelReportParts.notRecorded'),
        ]
      }),
    i18n.t('reports:modelReportParts.noFlowsComeFromOutside')
  )
}

function exposed(report: ModelReport): ReportPart {
  const kinds = new Map<string, string>([[i18n.t('reports:modelReportParts.wholeSystem'), i18n.t('reports:modelReportParts.system')]])
  for (const blueprint of report.blueprints) {
    blueprint.components.forEach((row) => kinds.set(row.name, 'Component'))
    blueprint.flows.forEach((row) => kinds.set(row.name, 'Flow'))
    blueprint.zones.forEach((row) => kinds.set(row.name, 'Zone'))
    blueprint.boundaries.forEach((row) => kinds.set(row.name, 'Boundary'))
  }
  const found = new Map<string, ReportThreat[]>()
  for (const threat of report.threats) {
    if (threat.status !== 'exposed') continue
    const targets = threat.wholeSystem ? [i18n.t('reports:modelReportParts.wholeSystem'), ...threat.targets] : threat.targets
    targets.forEach((target) => found.set(target, [...(found.get(target) ?? []), threat]))
  }
  const worst = (threats: ReportThreat[]) =>
    Math.min(...threats.map((threat) => severityRank(threat.severity)))
  return tablePart(
    i18n.t('reports:modelReportParts.exposedComponentsAndFlows'),
    [i18n.t('common:name'), i18n.t('reports:modelReportParts.kind'), i18n.t('reports:modelReportParts.highestSeverity'), i18n.t('reports:modelReportParts.exposedThreats')],
    [...found]
      .sort(([, first], [, second]) => worst(first) - worst(second))
      .map(([name, threats]) => [
        name,
        kinds.get(name) ?? '',
        severityLabel(SEVERITIES[worst(threats)] ?? ''),
        threats.map((threat) => `${threat.displayNumber} ${threat.name}`).join('\n'),
      ]),
    i18n.t('reports:modelReportParts.nothingIsExposed')
  )
}

const PARTS: Record<ModelReportType, (report: ModelReport) => ReportPart[]> = {
  executive: (report) => [
    summary(report),
    businessObjectives(report),
    scope(report),
    threatPart(
      i18n.t('reports:modelReportParts.exposedThreats'),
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
      i18n.t('common:threats'),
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
    threatPart(i18n.t('reports:modelReportParts.openThreats'), report, openThreats(report)),
    assumptions(report),
  ],
}

export const modelReportParts = (report: ModelReport, type: ModelReportType) =>
  PARTS[type](report)
