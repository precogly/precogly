import type { AriaLabelConfig } from '@xyflow/react'
import i18n, { currentLanguage } from '@/i18n'

let labels: Partial<AriaLabelConfig> = {}
let labelsLanguage = ''

/** The words of React Flow's own buttons and help for screen readers. The same object until
 *  the language changes, so the canvas isn't updated on every render. */
export function canvasLabels(): Partial<AriaLabelConfig> {
  if (labelsLanguage === currentLanguage()) return labels
  labelsLanguage = currentLanguage()
  labels = {
    'controls.ariaLabel': i18n.t('common:canvas.panel'),
    'controls.zoomIn.ariaLabel': i18n.t('common:canvas.zoomIn'),
    'controls.zoomOut.ariaLabel': i18n.t('common:canvas.zoomOut'),
    'controls.fitView.ariaLabel': i18n.t('common:canvas.fitView'),
    'controls.interactive.ariaLabel': i18n.t('common:canvas.toggleInteractivity'),
    'node.a11yDescription.default': i18n.t('common:canvas.nodeHelp'),
    'node.a11yDescription.keyboardDisabled': i18n.t('common:canvas.nodeKeyboardHelp'),
    'edge.a11yDescription.default': i18n.t('common:canvas.edgeHelp'),
  }
  return labels
}
