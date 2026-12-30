import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { SEVERITY_CLASSES } from '@/types/severity'
import { matrixLevel } from '../lib/ratings'
import type { Rating, Risk } from '../types/risk'

const SCALE = [1, 2, 3, 4, 5]

/** Where the matrix risks sit before and after their controls. */
export function BeforeAfterMatrix({ risks }: { risks: Risk[] }) {
  const { t } = useTranslation('risks')
  const matrixRisks = risks.filter(
    (risk) => risk.methodology === 'qualitative-matrix' && risk.inherent.level
  )
  if (matrixRisks.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('beforeAfterMatrix.beforeAndAfterControls')}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-8">
        <Grid title={t('beforeAfterMatrix.inherent')} ratings={matrixRisks.map((risk) => risk.inherent)} />
        <Grid title={t('beforeAfterMatrix.residual')} ratings={matrixRisks.map((risk) => risk.residual)} />
        <p className="self-end text-xs text-muted-foreground">{t('beforeAfterMatrix.likelihoodImpact')}</p>
      </CardContent>
    </Card>
  )
}

function Grid({ title, ratings }: { title: string; ratings: Rating[] }) {
  const { t } = useTranslation('risks')
  return (
    <div>
      <p className="mb-1 text-sm font-medium">{title}</p>
      <div className="grid grid-cols-5 gap-0.5" role="img" aria-label={t('grid.heatMap', { title })}>
        {[...SCALE].reverse().flatMap((likelihood) =>
          SCALE.map((impact) => {
            const count = ratings.filter(
              (rating) => rating.likelihood === likelihood && rating.impact === impact
            ).length
            const level = matrixLevel(likelihood, impact)
            return (
              <span
                key={`${likelihood}-${impact}`}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-sm text-sm font-semibold',
                  level && SEVERITY_CLASSES[level]
                )}
              >
                {count || ''}
              </span>
            )
          })
        )}
      </div>
    </div>
  )
}
