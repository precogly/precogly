/** The sections of the item report, for auditors. */

import { requirementText } from '@/features/compliance/lib/requirement-text'
import { signOffLabel } from '@/features/portfolio/lib/figures'
import { criticalityLabel } from '@/features/portfolio/lib/item-display'
import { LIFECYCLE_LABELS } from '@/features/portfolio/types/portfolio'
import {
  REVIEW_KIND_LABELS,
  SIGN_METHOD_LABELS,
  type ThreatModelVersion,
} from '@/features/portfolio/types/sign-off'
import {
  APPROVAL_METHOD_LABELS,
  ASSESSMENT_STATUS_LABELS,
  CONCLUSION_LABELS,
  RISK_STATUS_LABELS,
  STRATEGY_LABELS,
} from '@/features/risks/types/risk'
import type { ItemReport, ReportedControl } from '@/features/reports/types/item-report'
import {
  REQUIREMENT_STATUS_LABELS,
  type Requirement,
} from '@/features/verifications/types/requirement'
import { PLAN_TYPE_LABELS } from '@/features/verifications/types/plan'
import { ownerLabel } from '@/lib/owner-label'
import { formatDate } from '@/lib/format'
import { SEVERITY_LABELS, type Severity } from '@/types/severity'
import { CONTROL_STATUS_LABELS, VERIFICATION_LABELS } from '@/types/verification'
import { table, tablePart, type ReportBlock, type ReportPart } from './blocks'

const personName = (person: { name: string; email: string } | null) =>
  person?.name || person?.email || ''

const severityLabel = (severity: Severity | '' | undefined) =>
  severity ? SEVERITY_LABELS[severity] : 'Not rated'

const approvalLabel = (method: string) =>
  APPROVAL_METHOD_LABELS[method as keyof typeof APPROVAL_METHOD_LABELS] ??
  SIGN_METHOD_LABELS[method as keyof typeof SIGN_METHOD_LABELS] ??
  method

const approvalText = (method: string, reason: string) =>
  [approvalLabel(method), reason].filter(Boolean).join(': ')

function itemPart(report: ItemReport): ReportPart {
  const { item } = report
  return {
    title: 'Item',
    blocks: [
      {
        kind: 'facts',
        facts: [
          ['Name', item.name],
          ['Type', item.typeName ?? 'Organization'],
          ['Description', item.description],
          ['Criticality', item.criticality ? criticalityLabel(item) : ''],
          ['Lifecycle', item.lifecycleState ? LIFECYCLE_LABELS[item.lifecycleState] : ''],
          ['Version', item.version],
          ['Date of placing on the market', item.placedOnMarketOn ?? ''],
          ['End of support date', item.supportEndsOn ?? ''],
          ['Owning OU', item.owningOrgUnit],
          ['Owner', ownerLabel({ ownerPerson: item.owner, ownerName: item.ownerName })],
          [
            'Data handled',
            [item.dataHandled?.join(', '), item.dataClassification].filter(Boolean).join(' · '),
          ],
          [
            'Certifications',
            (item.certifications ?? [])
              .map((row) =>
                row.expiry ? `${row.standard}, expires ${row.expiry}` : row.standard
              )
              .join('\n'),
          ],
          ['Items included', report.itemsIncluded.map((row) => row.name).join(', ')],
        ],
      },
    ],
  }
}

function summaryPart({ figures }: ItemReport): ReportPart {
  const { threats, controls, requirements } = figures
  const facts: Array<[string, string]> = []
  if (threats) {
    facts.push([
      'Threats mitigated',
      `${threats.mitigated} of ${threats.total}, ${threats.exposed} exposed, ${threats.setAside} set aside (${threats.setAsideHigh} High)`,
    ])
  }
  if (controls) {
    facts.push([
      'Controls verified',
      `${controls.verified} of ${controls.total}, ${controls.failing} failing, ${controls.notChecked} not checked`,
    ])
  }
  if (requirements) {
    facts.push([
      'Requirements met',
      `${requirements.met} of ${requirements.total}, ${requirements.failing} failing, ${requirements.noControl} no control, ${requirements.notChecked} not checked`,
    ])
  }
  return { title: 'Summary', blocks: [{ kind: 'facts', facts }] }
}

const signedText = (version: ThreatModelVersion) =>
  [
    formatDate(version.signedAt),
    personName(version.signedBy),
    approvalText(version.signMethod, version.overrideReason),
  ]
    .filter(Boolean)
    .join(' · ')

function threatModelPart(report: ItemReport): ReportPart {
  const part = tablePart(
    'Threat models',
    ['Threat model', 'Item', 'Status'],
    report.threatModels.map((model) => [
      model.isMain ? `${model.name} (main)` : model.name,
      model.itemName,
      signOffLabel(model.signOff),
    ]),
    'No threat models.'
  )
  const versions = report.threatModels.flatMap((model) =>
    model.versions.map((version) => [
      model.name,
      `v${version.number}`,
      signedText(version),
      version.reviews
        .map((review) =>
          [
            REVIEW_KIND_LABELS[review.kind],
            personName(review.reviewer),
            formatDate(review.createdAt),
            review.comment,
          ]
            .filter(Boolean)
            .join(' · ')
        )
        .join('\n'),
    ])
  )
  if (versions.length) {
    part.blocks.push(
      table(
        ['Threat model', 'Version', 'Attested or approved', 'Reviews'],
        versions,
        'Versions'
      )
    )
  }
  return part
}

function riskParts(report: ItemReport): ReportPart[] {
  const parts: ReportPart[] = []
  if (report.risks) {
    parts.push(
      tablePart(
        'Risks',
        ['Risk', 'Item', 'Inherent', 'Residual', 'Status', 'Response', 'Owner'],
        report.risks.map((risk) => [
          `${risk.name}\n${risk.statement}`,
          risk.itemName,
          severityLabel(risk.inherent.level),
          severityLabel(risk.residual.level),
          RISK_STATUS_LABELS[risk.status],
          risk.responses
            .map((response) =>
              [
                STRATEGY_LABELS[response.strategy],
                response.controls.map((control) => control.displayNumber).join(', '),
                response.description,
              ]
                .filter(Boolean)
                .join(' · ')
            )
            .join('\n'),
          ownerLabel(risk),
        ]),
        'No risks.'
      )
    )
  }
  if (report.riskAssessments) {
    parts.push(
      tablePart(
        'Risk assessments',
        ['Assessment', 'Item', 'Performed', 'Conclusion', 'Assessors', 'Approval'],
        report.riskAssessments.map((assessment) => [
          `${assessment.name}\n${ASSESSMENT_STATUS_LABELS[assessment.status]}`,
          assessment.itemName,
          formatDate(assessment.performedAt),
          [
            assessment.conclusion && CONCLUSION_LABELS[assessment.conclusion],
            assessment.overallLevel && `Overall ${severityLabel(assessment.overallLevel)}`,
            assessment.summary,
          ]
            .filter(Boolean)
            .join('\n'),
          assessment.assessors.map(personName).join(', '),
          [
            formatDate(assessment.decidedAt),
            personName(assessment.decidedBy),
            approvalText(assessment.approvalMethod, assessment.overrideReason),
          ]
            .filter(Boolean)
            .join(' · '),
        ]),
        'No approved risk assessments.'
      )
    )
  }
  return parts
}

function controlPart(controls: ReportedControl[]): ReportPart {
  const part = tablePart(
    'Controls',
    ['Control', 'Item', 'Implementation status', 'Verification', 'Owner', 'Requirements'],
    controls.map((control) => [
      `${control.displayNumber} ${control.name}`,
      control.isInherited ? `Inherited from ${control.itemName}` : control.itemName,
      CONTROL_STATUS_LABELS[control.status],
      control.optedOutHere
        ? 'Not applicable (opted out)'
        : [
            VERIFICATION_LABELS[control.verification],
            control.evidenceFrom && `evidence from ${formatDate(control.evidenceFrom)}`,
          ]
            .filter(Boolean)
            .join(', '),
      ownerLabel(control),
      control.satisfies.map((row) => `${row.framework} ${row.code}`.trim()).join(', '),
    ]),
    'No controls.'
  )
  const proof = controls.flatMap((control) =>
    (control.evidence ?? []).map((row) => [
      control.displayNumber,
      row.outcome === 'pass' ? 'Accepted' : 'Failed',
      [row.text, row.comment].filter(Boolean).join('\n'),
      { links: row.links },
      `${formatDate(row.addedAt)} · ${personName(row.addedBy)}`,
      [
        formatDate(row.reviewedAt),
        personName(row.reviewer),
        approvalText(row.approvalMethod, row.overrideReason),
      ]
        .filter(Boolean)
        .join(' · '),
    ])
  )
  if (proof.length) {
    part.blocks.push(
      table(['Control', 'Result', 'Evidence', 'Links', 'Added', 'Reviewed'], proof, 'Proof')
    )
  }
  return part
}

function planPart(plans: NonNullable<ItemReport['plans']>): ReportPart {
  const blocks: ReportBlock[] = plans.map((plan) => {
    const title = [
      `${plan.name} (${PLAN_TYPE_LABELS[plan.type]})`,
      plan.itemName,
      plan.closedAt ? `closed ${formatDate(plan.closedAt)}` : 'open',
    ].join(' · ')
    return table(
      ['Test', 'Item', 'Results', 'Notes', 'Links', 'Reviewed', 'Requirements it led to'],
      plan.tests.map((test) => [
        test.name,
        test.itemName,
        test.targets
          .map((target) =>
            [
              target.label,
              target.outcome === 'pass' ? 'passed' : target.outcome === 'fail' ? 'failed' : 'no result',
              target.comment,
            ]
              .filter(Boolean)
              .join(' · ')
          )
          .join('\n') || (test.isExploratory ? 'Exploratory' : ''),
        test.text,
        { links: test.links },
        [formatDate(test.reviewedAt), personName(test.reviewer)].filter(Boolean).join(' · '),
        test.createdRequirements.map((row) => row.code).join(', '),
      ]),
      title
    )
  })
  if (!blocks.length) blocks.push({ kind: 'text', text: 'No verification plans.' })
  return { title: 'Verification plans', blocks }
}

const KIND_TITLES = {
  regulation: 'Regulation',
  certification: 'Certification',
  guidance: 'Guidance',
  verification: 'Verification',
  awareness: 'Awareness',
  unspecified: 'Other',
}

/** A parent that only groups others has no status of its own, only one per item. */
function requirementStatus(requirement: Requirement) {
  if (requirement.status && requirement.statuses.length <= 1) {
    return REQUIREMENT_STATUS_LABELS[requirement.status]
  }
  return requirement.statuses
    .map((row) => `${row.itemName}: ${REQUIREMENT_STATUS_LABELS[row.status]}`)
    .join('\n')
}

function requirementTable(title: string, requirements: Requirement[]) {
  return table(
    ['Code', 'Requirement', 'Status', 'Controls', 'Opt-outs and closing'],
    requirements.map((requirement) => [
      requirement.code,
      requirementText(requirement),
      requirementStatus(requirement),
      [
        ...new Set(
          requirement.controls.map(
            (control) =>
              `${control.displayNumber} ${control.name} (${VERIFICATION_LABELS[control.verification]})`
          )
        ),
      ].join('\n'),
      [
        ...requirement.optOuts.map(
          (optOut) => `${optOut.itemName} opted out (${optOut.state}): ${optOut.reason}`
        ),
        requirement.closedAt
          ? `Closed ${formatDate(requirement.closedAt)}: ${requirement.closedReason}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
    ]),
    title
  )
}

function compliancePart({ frameworks, requirements, mappings }: NonNullable<ItemReport['compliance']>): ReportPart {
  const blocks: ReportBlock[] = frameworks.map((framework) =>
    requirementTable(
      `${KIND_TITLES[framework.kind]}: ${framework.name} ${framework.version}`,
      requirements.filter((requirement) => requirement.framework === framework.id)
    )
  )
  const own = requirements.filter((requirement) => !requirement.framework)
  if (own.length) blocks.push(requirementTable('Requirements the organization wrote', own))
  if (mappings.length) {
    blocks.push(
      table(
        ['Requirement set', 'Requirement', 'Maps to', 'Requirement there'],
        mappings.map((mapping) => [
          mapping.fromFramework,
          `${mapping.fromCode} ${mapping.fromName}`,
          mapping.toFramework,
          `${mapping.toCode} ${mapping.toName}`,
        ]),
        'Mappings between requirement sets'
      )
    )
  }
  if (!blocks.length) blocks.push({ kind: 'text', text: 'No requirements.' })
  return { title: 'Compliance', blocks }
}

export function itemReportParts(report: ItemReport): ReportPart[] {
  return [
    itemPart(report),
    summaryPart(report),
    tablePart(
      'Needs attention',
      ['Item', 'What'],
      report.needsAttention.map((row) => [row.itemName, row.message]),
      'Nothing needs attention.'
    ),
    threatModelPart(report),
    ...riskParts(report),
    ...(report.controls ? [controlPart(report.controls)] : []),
    ...(report.plans ? [planPart(report.plans)] : []),
    ...(report.compliance ? [compliancePart(report.compliance)] : []),
  ]
}
