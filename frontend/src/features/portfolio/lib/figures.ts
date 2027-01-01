import i18n from '@/i18n'
import type {
  Figures,
  ItemFigures,
  PortfolioFigures,
  WaitingForMe,
} from '@/features/portfolio/types/figures'
import type { SignOff, VersionLine } from '@/features/portfolio/types/sign-off'
import { formatDate } from '@/lib/format'

function addUp<Area extends object>(rows: Array<Area | null>): Area | null {
  const readable = rows.filter((row): row is Area => row !== null)
  if (readable.length === 0) return null
  return readable.reduce((sum, row) => {
    const next = { ...sum } as Record<string, number>
    for (const [name, value] of Object.entries(row)) next[name] += value
    return next as Area
  })
}

/** The cards: each item's own figures, added up over the items in scope. */
export function scopeTotals(figures: PortfolioFigures, itemIds: number[]): Figures {
  const rows = itemIds.flatMap((itemId) => figures.items[String(itemId)]?.own ?? [])
  return {
    threats: addUp(rows.map((row) => row.threats)),
    controls: addUp(rows.map((row) => row.controls)),
    requirements: addUp(rows.map((row) => row.requirements)),
  }
}

const WAITING_KINDS = ['threatModels', 'evidence', 'changes', 'riskAssessments'] as const

export function scopeWaiting(waiting: WaitingForMe, itemIds: number[]) {
  const inScope = new Set(itemIds)
  let count = 0
  const parts: string[] = []
  for (const kind of WAITING_KINDS) {
    const found = waiting[kind].filter((id) => inScope.has(id)).length
    if (!found) continue
    count += found
    parts.push(i18n.t(`portfolio:figures.waiting.${kind}`, { count: found }))
  }
  return { count, detail: parts.join(' · ') }
}

export const percentage = (part: number, total: number) =>
  total > 0 ? `${Math.round((part / total) * 100)}%` : '-'

/** "roll-up": all of it is from below. "incl. 1 child": both. */
export function rollUpLabel(figures: Pick<ItemFigures, 'hasOwnWork' | 'childrenWithWork'>) {
  const count = figures.childrenWithWork
  if (count === 0) return ''
  if (!figures.hasOwnWork) return i18n.t('portfolio:figures.rollUp')
  return i18n.t('portfolio:figures.inclChildren', { count })
}

export function signOffLabel(signOff: SignOff): string {
  if (signOff.state === 'in-review') return i18n.t('portfolio:figures.inReview')
  if (signOff.state === 'changes-requested') return i18n.t('portfolio:figures.changesRequested')
  const version = signOff.lastVersion
  if (!version) return i18n.t('portfolio:figures.draft')
  const word = version.state === 'approved' ? i18n.t('portfolio:figures.approved') : i18n.t('portfolio:figures.attested')
  return signOff.changedSince ? i18n.t('portfolio:figures.changedSince', { word }) : `${word} v${version.number}`
}

export const lastVersionLabel = (version: VersionLine | null) =>
  version
    ? [`v${version.number}`, formatDate(version.signedAt), version.signedBy]
        .filter(Boolean)
        .join(' · ')
    : '-'
