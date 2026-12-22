/** 0 = no fire, 1 = smoke only, 2 to 5 = from one small flame to a blaze. */
export type FireLevel = 0 | 1 | 2 | 3 | 4 | 5

/**
 * How hard an element burns. Open threats feed the fire, in steps so a large
 * count does not bury the element. Threats being mitigated only smoke.
 */
export function fireLevel(open: number, mitigating: number): FireLevel {
  if (open >= 7) return 5
  if (open >= 4) return 4
  if (open >= 2) return 3
  if (open === 1) return 2
  return mitigating > 0 ? 1 : 0
}

/** Fire levels by canvas id. Accepted, delegated and eliminated threats do not burn. */
export function summarizeFires(threats: Array<{ status: string; targetIds: string[] }>): Map<string, FireLevel> {
  const counts = new Map<string, { open: number; mitigating: number }>()
  for (const { status, targetIds } of threats) {
    if (status !== 'open' && status !== 'mitigate') continue
    for (const id of targetIds) {
      const count = counts.get(id) ?? { open: 0, mitigating: 0 }
      if (status === 'open') count.open++
      else count.mitigating++
      counts.set(id, count)
    }
  }
  return new Map([...counts].map(([id, count]) => [id, fireLevel(count.open, count.mitigating)]))
}
