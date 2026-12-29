import { describe, it, expect } from 'vitest'
import { FLOW_TYPES } from '@/types/domain'
import {
  FLOW_LINE_STYLES,
  FLOW_TYPE_CHIP_CLASSES,
  describeVisibleFlowTypes,
  flowTypeShortLabel,
  getFlowLineStyle,
  isFlowFilterActive,
  isFlowTypeVisible,
  toggleFlowTypeVisibility,
} from '../lib/flow-visibility'

describe('flow type filter (plan F22)', () => {
  describe('isFlowTypeVisible', () => {
    it('shows every type when no list is stored', () => {
      expect(isFlowTypeVisible('data', undefined)).toBe(true)
      expect(isFlowTypeVisible('signal', null)).toBe(true)
    })

    it('hides a type that is not in the stored list', () => {
      expect(isFlowTypeVisible('data', ['signal', 'control'])).toBe(false)
      expect(isFlowTypeVisible('signal', ['signal', 'control'])).toBe(true)
    })

    it('hides every type when the list is empty', () => {
      expect(isFlowTypeVisible('data', [])).toBe(false)
    })
  })

  describe('isFlowFilterActive', () => {
    it('is off with no list or with every type listed', () => {
      expect(isFlowFilterActive(undefined)).toBe(false)
      expect(isFlowFilterActive(FLOW_TYPES.map((entry) => entry.value))).toBe(false)
    })

    it('is on as soon as one type is missing', () => {
      expect(isFlowFilterActive(['data'])).toBe(true)
      expect(isFlowFilterActive([])).toBe(true)
    })
  })

  describe('toggleFlowTypeVisibility', () => {
    it('unticking data from "all" leaves every other type', () => {
      const next = toggleFlowTypeVisibility(undefined, 'data')
      expect(next).toBeDefined()
      expect(next).not.toContain('data')
      expect(next).toHaveLength(FLOW_TYPES.length - 1)
    })

    it('ticking the last missing type goes back to "all" (nothing stored)', () => {
      const allButData = FLOW_TYPES.map((entry) => entry.value).filter((value) => value !== 'data')
      expect(toggleFlowTypeVisibility(allButData, 'data')).toBeUndefined()
    })

    it('keeps the spec order whatever the click order', () => {
      const next = toggleFlowTypeVisibility(['signal'], 'data')
      expect(next).toEqual(['data', 'signal'])
    })

    it('can hide everything', () => {
      expect(toggleFlowTypeVisibility(['signal'], 'signal')).toEqual([])
    })
  })

  describe('describeVisibleFlowTypes', () => {
    it('says "All flows" with no filter', () => {
      expect(describeVisibleFlowTypes(undefined)).toBe('All flows')
    })

    it('lists the ticked short names, spec order', () => {
      expect(describeVisibleFlowTypes(['control', 'data', 'signal'])).toBe('Data, Control, Signal')
    })

    it('says "No flows" for an empty list', () => {
      expect(describeVisibleFlowTypes([])).toBe('No flows')
    })
  })

  describe('canvas line style by security', () => {
    it('draws an encrypted flow solid', () => {
      expect(getFlowLineStyle('data', true).strokeDasharray).toBeUndefined()
      expect(getFlowLineStyle('message', true).strokeDasharray).toBeUndefined()
    })

    it('draws a flow that is not encrypted dotted', () => {
      expect(getFlowLineStyle('data', false).strokeDasharray).toBe('2 4')
    })

    it('gives a flow with no security recorded its own pattern', () => {
      const unknown = getFlowLineStyle('data', undefined)
      expect(unknown.strokeDasharray).toBe('8 4 2 4')
      expect(unknown).toBe(FLOW_LINE_STYLES.unknown)
      expect(getFlowLineStyle('data', null)).toBe(FLOW_LINE_STYLES.unknown)
    })

    it('keeps the long dash for a physical flow whatever its security says', () => {
      expect(getFlowLineStyle('physical', true).strokeDasharray).toBe('20 5')
      expect(getFlowLineStyle('physical', false).strokeDasharray).toBe('20 5')
      expect(getFlowLineStyle('physical', undefined).strokeDasharray).toBe('20 5')
    })

    it('keeps the four line styles apart', () => {
      const patterns = Object.values(FLOW_LINE_STYLES).map((style) => style.strokeDasharray ?? 'solid')
      expect(new Set(patterns).size).toBe(patterns.length)
    })

    it('does not let the flow type change the line', () => {
      expect(getFlowLineStyle('signal', false)).toBe(getFlowLineStyle('data', false))
    })
  })

  describe('canvas chip by flow type', () => {
    it('has a chip colour for every flow type', () => {
      for (const entry of FLOW_TYPES) {
        expect(FLOW_TYPE_CHIP_CLASSES[entry.value]).toBeTruthy()
      }
    })

    it('names every type on the chip, data included', () => {
      expect(flowTypeShortLabel('data')).toBe('Data')
      expect(flowTypeShortLabel('signal')).toBe('Signal')
      expect(flowTypeShortLabel('physical')).toBe('Physical')
    })
  })
})
