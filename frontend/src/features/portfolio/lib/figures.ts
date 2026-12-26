import { format } from 'date-fns'
import type {
  Figures,
  ItemFigures,
  PortfolioFigures,
  WaitingForMe,
} from '@/features/portfolio/types/figures'
import type { SignOff, VersionLine } from '@/features/portfolio/types/sign-off'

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

const WAITING_NOUNS: Record<keyof WaitingForMe, [string, string]> = {
  threatModels: ['threat model', 'threat models'],
  evidence: ['evidence', 'evidence'],
  changes: ['change', 'changes'],
  riskAssessments: ['assessment', 'assessments'],
}

export function scopeWaiting(waiting: WaitingForMe, itemIds: number[]) {
  const inScope = new Set(itemIds)
  let count = 0
  const parts: string[] = []
  for (const [kind, [one, many]] of Object.entries(WAITING_NOUNS)) {
    const found = waiting[kind as keyof WaitingForMe].filter((id) => inScope.has(id)).length
    if (!found) continue
    count += found
    parts.push(`${found} ${found === 1 ? one : many}`)
  }
  return { count, detail: parts.join(' · ') }
}

export const percentage = (part: number, total: number) =>
  total > 0 ? `${Math.round((part / total) * 100)}%` : '-'

/** "roll-up": all of it is from below. "incl. 1 child": both. */
export function rollUpLabel(figures: Pick<ItemFigures, 'hasOwnWork' | 'childrenWithWork'>) {
  const count = figures.childrenWithWork
  if (count === 0) return ''
  if (!figures.hasOwnWork) return 'roll-up'
  return `incl. ${count} ${count === 1 ? 'child' : 'children'}`
}

export const formatDay = (value: string | null | undefined) =>
  value ? format(new Date(value), 'd MMM yyyy') : ''

export function signOffLabel(signOff: SignOff): string {
  if (signOff.state === 'in-review') return 'In review'
  if (signOff.state === 'changes-requested') return 'Changes requested'
  const version = signOff.lastVersion
  if (!version) return 'Draft'
  const word = version.state === 'approved' ? 'Approved' : 'Attested'
  return signOff.changedSince ? `${word}, changed since` : `${word} v${version.number}`
}

export const lastVersionLabel = (version: VersionLine | null) =>
  version
    ? [`v${version.number}`, formatDay(version.signedAt), version.signedBy]
        .filter(Boolean)
        .join(' · ')
    : '-'
