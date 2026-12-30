/** The sections of the item report, for auditors. */

import i18n from '@/i18n'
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
  severity ? SEVERITY_LABELS[severity] : i18n.t('reports:itemReportParts.notRated')

const approvalLabel = (method: string) =>
  APPROVAL_METHOD_LABELS[method as keyof typeof APPROVAL_METHOD_LABELS] ??
  SIGN_METHOD_LABELS[method as keyof typeof SIGN_METHOD_LABELS] ??
  method

const approvalText = (method: string, reason: string) =>
  [approvalLabel(method), reason].filter(Boolean).join(': ')

function itemPart(report: ItemReport): ReportPart {
  const { item } = report
  return {
    title: i18n.t('reports:itemReportParts.item'),
    blocks: [
      {
        kind: 'facts',
        facts: [
          [i18n.t('common:name'), item.name],
          [i18n.t('common:type'), item.typeName ?? i18n.t('reports:itemReportParts.organization')],
          [i18n.t('common:description'), item.description],
          [i18n.t('reports:itemReportParts.criticality'), item.criticality ? criticalityLabel(item) : ''],
          [i18n.t('reports:itemReportParts.lifecycle'), item.lifecycleState ? LIFECYCLE_LABELS[item.lifecycleState] : ''],
          [i18n.t('reports:itemReportParts.version'), item.version],
          [i18n.t('reports:itemReportParts.dateOfPlacingOnTheMarket'), item.placedOnMarketOn ?? ''],
          [i18n.t('reports:itemReportParts.endOfSupportDate'), item.supportEndsOn ?? ''],
          [i18n.t('reports:itemReportParts.owningOu'), item.owningOrgUnit],
          [i18n.t('common:owner'), ownerLabel({ ownerPerson: item.owner, ownerName: item.ownerName })],
          [
            i18n.t('reports:itemReportParts.dataHandled'),
            [item.dataHandled?.join(', '), item.dataClassification].filter(Boolean).join(' · '),
          ],
          [
            i18n.t('reports:itemReportParts.certifications'),
            (item.certifications ?? [])
              .map((row) =>
                row.expiry ? i18n.t('reports:itemReportParts.expires', { standard: row.standard, expiry: row.expiry }) : row.standard
              )
              .join('\n'),
          ],
          [i18n.t('reports:itemReportParts.itemsIncluded'), report.itemsIncluded.map((row) => row.name).join(', ')],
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
      i18n.t('reports:itemReportParts.threatsMitigated'),
      i18n.t('reports:itemReportParts.ofExposedSetAsideHigh', { mitigated: threats.mitigated, total: threats.total, exposed: threats.exposed, setAside: threats.setAside, setAsideHigh: threats.setAsideHigh }),
    ])
  }
  if (controls) {
    facts.push([
      i18n.t('reports:itemReportParts.controlsVerified'),
      i18n.t('reports:itemReportParts.ofFailingNotChecked', { verified: controls.verified, total: controls.total, failing: controls.failing, notChecked: controls.notChecked }),
    ])
  }
  if (requirements) {
    facts.push([
      i18n.t('reports:itemReportParts.requirementsMet'),
      i18n.t('reports:itemReportParts.ofFailingNoControlNotChecked', { met: requirements.met, total: requirements.total, failing: requirements.failing, noControl: requirements.noControl, notChecked: requirements.notChecked }),
    ])
  }
  return { title: i18n.t('reports:itemReportParts.summary'), blocks: [{ kind: 'facts', facts }] }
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
    i18n.t('reports:itemReportParts.threatModels'),
    [i18n.t('reports:itemReportParts.threatModel'), i18n.t('reports:itemReportParts.item'), i18n.t('common:status')],
    report.threatModels.map((model) => [
      model.isMain ? i18n.t('reports:itemReportParts.main', { name: model.name }) : model.name,
      model.itemName,
      signOffLabel(model.signOff),
    ]),
    i18n.t('reports:itemReportParts.noThreatModels')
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
        [i18n.t('reports:itemReportParts.threatModel'), i18n.t('reports:itemReportParts.version'), i18n.t('reports:itemReportParts.attestedOrApproved'), i18n.t('reports:itemReportParts.reviews')],
        versions,
        i18n.t('reports:itemReportParts.versions')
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
        i18n.t('reports:itemReportParts.risks'),
        [i18n.t('reports:itemReportParts.risk'), i18n.t('reports:itemReportParts.item'), i18n.t('reports:itemReportParts.inherent'), i18n.t('reports:itemReportParts.residual'), i18n.t('common:status'), i18n.t('reports:itemReportParts.response'), i18n.t('common:owner')],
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
        i18n.t('reports:itemReportParts.noRisks')
      )
    )
  }
  if (report.riskAssessments) {
    parts.push(
      tablePart(
        i18n.t('reports:itemReportParts.riskAssessments'),
        [i18n.t('reports:itemReportParts.assessment'), i18n.t('reports:itemReportParts.item'), i18n.t('reports:itemReportParts.performed'), i18n.t('reports:itemReportParts.conclusion'), i18n.t('reports:itemReportParts.assessors'), i18n.t('reports:itemReportParts.approval')],
        report.riskAssessments.map((assessment) => [
          `${assessment.name}\n${ASSESSMENT_STATUS_LABELS[assessment.status]}`,
          assessment.itemName,
          formatDate(assessment.performedAt),
          [
            assessment.conclusion && CONCLUSION_LABELS[assessment.conclusion],
            assessment.overallLevel && i18n.t('reports:itemReportParts.overall', { severityLabel: severityLabel(assessment.overallLevel) }),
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
        i18n.t('reports:itemReportParts.noApprovedRiskAssessments')
      )
    )
  }
  return parts
}

function controlPart(controls: ReportedControl[]): ReportPart {
  const part = tablePart(
    i18n.t('common:controls'),
    [i18n.t('common:control'), i18n.t('reports:itemReportParts.item'), i18n.t('reports:itemReportParts.implementationStatus'), i18n.t('reports:itemReportParts.verification'), i18n.t('common:owner'), i18n.t('reports:itemReportParts.requirements')],
    controls.map((control) => [
      `${control.displayNumber} ${control.name}`,
      control.isInherited ? i18n.t('reports:itemReportParts.inheritedFrom', { itemName: control.itemName }) : control.itemName,
      CONTROL_STATUS_LABELS[control.status],
      control.optedOutHere
        ? i18n.t('reports:itemReportParts.notApplicableOptedOut')
        : [
            VERIFICATION_LABELS[control.verification],
            control.evidenceFrom && i18n.t('reports:itemReportParts.evidenceFrom', { date: formatDate(control.evidenceFrom) }),
          ]
            .filter(Boolean)
            .join(', '),
      ownerLabel(control),
      control.satisfies.map((row) => `${row.framework} ${row.code}`.trim()).join(', '),
    ]),
    i18n.t('reports:itemReportParts.noControls')
  )
  const proof = controls.flatMap((control) =>
    (control.evidence ?? []).map((row) => [
      control.displayNumber,
      row.outcome === 'pass' ? i18n.t('reports:itemReportParts.accepted') : i18n.t('reports:itemReportParts.failed'),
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
      table([i18n.t('common:control'), i18n.t('reports:itemReportParts.result'), i18n.t('reports:itemReportParts.evidence'), i18n.t('reports:itemReportParts.links'), i18n.t('reports:itemReportParts.added'), i18n.t('reports:itemReportParts.reviewed')], proof, i18n.t('reports:itemReportParts.proof'))
    )
  }
  return part
}

function planPart(plans: NonNullable<ItemReport['plans']>): ReportPart {
  const blocks: ReportBlock[] = plans.map((plan) => {
    const title = [
      `${plan.name} (${PLAN_TYPE_LABELS[plan.type]})`,
      plan.itemName,
      plan.closedAt ? i18n.t('reports:itemReportParts.closed', { date: formatDate(plan.closedAt) }) : 'open',
    ].join(' · ')
    return table(
      [i18n.t('reports:itemReportParts.test'), i18n.t('reports:itemReportParts.item'), i18n.t('reports:itemReportParts.results'), i18n.t('common:notes'), i18n.t('reports:itemReportParts.links'), i18n.t('reports:itemReportParts.reviewed'), i18n.t('reports:itemReportParts.requirementsItLedTo')],
      plan.tests.map((test) => [
        test.name,
        test.itemName,
        test.targets
          .map((target) =>
            [
              target.label,
              target.outcome === 'pass' ? 'passed' : target.outcome === 'fail' ? 'failed' : i18n.t('reports:itemReportParts.noResult'),
              target.comment,
            ]
              .filter(Boolean)
              .join(' · ')
          )
          .join('\n') || (test.isExploratory ? i18n.t('reports:itemReportParts.exploratory') : ''),
        test.text,
        { links: test.links },
        [formatDate(test.reviewedAt), personName(test.reviewer)].filter(Boolean).join(' · '),
        test.createdRequirements.map((row) => row.code).join(', '),
      ]),
      title
    )
  })
  if (!blocks.length) blocks.push({ kind: 'text', text: i18n.t('reports:itemReportParts.noVerificationPlans') })
  return { title: i18n.t('reports:itemReportParts.verificationPlans'), blocks }
}

const KIND_TITLES = {
  get regulation() {
    return i18n.t('reports:kindTitles.regulation')
  },
  get certification() {
    return i18n.t('reports:kindTitles.certification')
  },
  get guidance() {
    return i18n.t('reports:kindTitles.guidance')
  },
  get verification() {
    return i18n.t('reports:kindTitles.verification')
  },
  get awareness() {
    return i18n.t('reports:kindTitles.awareness')
  },
  get unspecified() {
    return i18n.t('reports:kindTitles.unspecified')
  },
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
    [i18n.t('reports:itemReportParts.code'), i18n.t('reports:itemReportParts.requirement'), i18n.t('common:status'), i18n.t('common:controls'), i18n.t('reports:itemReportParts.optOutsAndClosing')],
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
          (optOut) => i18n.t('reports:itemReportParts.optedOut', { itemName: optOut.itemName, state: optOut.state, reason: optOut.reason })
        ),
        requirement.closedAt
          ? i18n.t('reports:itemReportParts.closedOnWithReason', { date: formatDate(requirement.closedAt), closedReason: requirement.closedReason })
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
  if (own.length) blocks.push(requirementTable(i18n.t('reports:itemReportParts.ownRequirements'), own))
  if (mappings.length) {
    blocks.push(
      table(
        [i18n.t('reports:itemReportParts.requirementSet'), i18n.t('reports:itemReportParts.requirement'), i18n.t('reports:itemReportParts.mapsTo'), i18n.t('reports:itemReportParts.requirementThere')],
        mappings.map((mapping) => [
          mapping.fromFramework,
          `${mapping.fromCode} ${mapping.fromName}`,
          mapping.toFramework,
          `${mapping.toCode} ${mapping.toName}`,
        ]),
        i18n.t('reports:itemReportParts.mappingsBetweenRequirementSets')
      )
    )
  }
  if (!blocks.length) blocks.push({ kind: 'text', text: i18n.t('reports:itemReportParts.noRequirements') })
  return { title: i18n.t('reports:itemReportParts.compliance'), blocks }
}

export function itemReportParts(report: ItemReport): ReportPart[] {
  return [
    itemPart(report),
    summaryPart(report),
    tablePart(
      i18n.t('reports:itemReportParts.needsAttention'),
      [i18n.t('reports:itemReportParts.item'), i18n.t('reports:itemReportParts.what')],
      report.needsAttention.map((row) => [row.itemName, row.message]),
      i18n.t('reports:itemReportParts.nothingNeedsAttention')
    ),
    threatModelPart(report),
    ...riskParts(report),
    ...(report.controls ? [controlPart(report.controls)] : []),
    ...(report.plans ? [planPart(report.plans)] : []),
    ...(report.compliance ? [compliancePart(report.compliance)] : []),
  ]
}
