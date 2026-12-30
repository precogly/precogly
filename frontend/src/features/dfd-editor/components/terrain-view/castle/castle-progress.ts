import i18n from '@/i18n'

/** How far the castle view is with loading. */
export interface CastleProgress {
  /** From 0 to 1. At 1 the first picture is on screen. */
  done: number
  step: string
}

export const CASTLE_STEPS = {
  get open() {
    return i18n.t('dfd-editor:castleSteps.open')
  },
  get textures() {
    return i18n.t('dfd-editor:castleSteps.textures')
  },
  get models() {
    return i18n.t('dfd-editor:castleSteps.models')
  },
  get walls() {
    return i18n.t('dfd-editor:castleSteps.walls')
  },
  get scene() {
    return i18n.t('dfd-editor:castleSteps.scene')
  },
} as const
