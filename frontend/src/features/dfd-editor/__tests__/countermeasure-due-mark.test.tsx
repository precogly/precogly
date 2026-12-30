import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CountermeasureDetailDialog } from '../components/threat-analysis/CountermeasureDetailDialog'
import type { AnalysisCountermeasure, AnalysisThreat, CountermeasureStatus } from '../types/threat-analysis'

// The real dialog renders into a portal, which a static render leaves out.
vi.mock('@/components/ui/dialog', () => {
  const Passthrough = ({ children }: { children?: ReactNode }) => <div>{children}</div>
  return {
    Dialog: Passthrough,
    DialogContent: Passthrough,
    DialogDescription: Passthrough,
    DialogFooter: Passthrough,
    DialogHeader: Passthrough,
    DialogTitle: Passthrough,
  }
})

/** Whether the due date field is drawn in red. */
function dueDateIsRed(status: CountermeasureStatus, dueDate: string): boolean {
  const countermeasure = {
    id: '1',
    countermeasureId: '1',
    countermeasureName: 'MFA',
    displayNumber: 'C1',
    number: 1,
    status,
    dueDate,
  } as AnalysisCountermeasure
  const threat = { backendThreatId: 1, displayNumber: 'T1' } as AnalysisThreat
  const noop = () => {}
  const markup = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <CountermeasureDetailDialog
        threatModelId="1"
        threat={threat}
        countermeasure={countermeasure}
        onClose={noop}
        onStatusChange={noop}
        onAssignOwner={noop}
        onPriorityChange={noop}
        onDueDateChange={noop}
        onExternalTicketChange={noop}
        onRequestDelete={noop}
        onEditCompliance={noop}
        onOpenThreat={noop}
      />
    </QueryClientProvider>
  )
  const input = markup.match(/<input[^>]*aria-label="Due date"[^>]*>/)
  expect(input).not.toBeNull()
  return input![0].includes('border-red-500')
}

describe('due date in the countermeasure dialog', () => {
  const originalTimeZone = process.env.TZ

  beforeEach(() => {
    process.env.TZ = 'Asia/Kolkata'
    vi.useFakeTimers()
    // 30 December in India, still 29 December in UTC.
    vi.setSystemTime(new Date('2026-12-29T20:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    process.env.TZ = originalTimeZone
  })

  it('marks a past due date on a control not yet in effect', () => {
    expect(dueDateIsRed('planned', '2026-12-01')).toBe(true)
  })

  it.each(['implemented', 'verified', 'platform'] as const)('does not mark a %s control', (status) => {
    expect(dueDateIsRed(status, '2026-12-01')).toBe(false)
  })

  it("uses the viewer's date, not the UTC one", () => {
    expect(dueDateIsRed('planned', '2026-12-29')).toBe(true)
    expect(dueDateIsRed('planned', '2026-12-30')).toBe(false)
  })
})
