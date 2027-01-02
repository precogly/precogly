/** The step of a column in the "By Use Case" view: 1 use cases, 2 abuse cases, 3 threats, 4 countermeasures. */

import { useTranslation } from 'react-i18next'

export function StepNumber({ step }: { step: number }) {
  const { t } = useTranslation('dfd-editor')
  return (
    <span
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-accent text-[11px] font-semibold text-slate-700 dark:text-muted-foreground"
      aria-label={t('stepNumber.step', { step })}
    >
      {step}
    </span>
  )
}
