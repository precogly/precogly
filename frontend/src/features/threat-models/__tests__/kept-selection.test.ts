import { describe, expect, it } from 'vitest'
import { targetSelection } from '@/features/dfd-editor/components/threat-analysis/analysis-selection'
import { placeOf, chosenUseCase } from '../components/analysis/kept-selection'
import { makeTarget, makeThreat } from './threat-fixtures'

const threats = [
  makeThreat(1, {
    targets: [makeTarget('component', 5)],
    abuseCases: [
      { id: 8, name: 'Steal a card' },
      { id: 9, name: 'Replay an order' },
    ],
  }),
  makeThreat(2, { targets: [makeTarget('zone', 3)] }),
]
const nothing = { place: null, useCase: null, threatId: null }

describe('what stays selected when the view changes', () => {
  it('Component View goes to the open threat, unless a place was chosen', () => {
    expect(placeOf(nothing, threats)).toBeNull()
    expect(placeOf({ ...nothing, threatId: 2 }, threats)).toEqual(targetSelection('zone', 3))
    const place = targetSelection('zone', 1)
    expect(placeOf({ ...nothing, threatId: 2, place }, threats)).toEqual(place)
  })

  it('By Use Case goes to an abuse case of the open threat', () => {
    expect(chosenUseCase({ ...nothing, threatId: 1 }, threats)).toEqual({ kind: 'abuseCase', abuseCaseId: 8 })
    const second = { kind: 'abuseCase', abuseCaseId: 9, useCaseId: 4 } as const
    expect(chosenUseCase({ ...nothing, threatId: 1, useCase: second }, threats)).toEqual(second)
  })

  it('By Use Case stays where it was for a threat without an abuse case', () => {
    const useCase = { kind: 'useCase', useCaseId: 4 } as const
    expect(chosenUseCase({ ...nothing, threatId: 2, useCase }, threats)).toEqual(useCase)
  })
})
