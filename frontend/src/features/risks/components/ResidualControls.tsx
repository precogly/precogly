import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ControlStatusBadge, VerificationBadge } from '@/components/shared/StatusBadges'
import { formatDate } from '@/lib/format'
import type { RiskDetail } from '../types/risk'

const percent = (share: number) => `${Math.round(share * 100)}%`

/** Why the residual is what it is. */
export function ResidualControls({
  risk,
  onOpenControl,
}: {
  risk: RiskDetail
  onOpenControl: (controlId: number) => void
}) {
  const { t } = useTranslation('risks')
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('residualControls.residualWorkedOutNotTyped')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {risk.methodology === 'manual' ? (
          <p>{t('residualControls.ratedByHandSoItIs', { rationale: risk.rationale })}</p>
        ) : risk.countedControls.length === 0 ? (
          <p className="text-muted-foreground">
            {t('residualControls.noControlCountsYetSoThe')}
          </p>
        ) : (
          <>
            <ul className="divide-y">
              {risk.countedControls.map((control) => (
                <li key={control.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Button
                    variant="link"
                    className="h-auto p-0"
                    onClick={() => onOpenControl(control.id)}
                  >
                    {control.displayNumber} {control.name}
                  </Button>
                  <ControlStatusBadge status={control.status} />
                  <VerificationBadge verification={control.verification} />
                  {control.verification === 'verified' && control.evidenceFrom && (
                    <span className="text-muted-foreground">
                      {t('residualControls.evidenceFrom', { date: formatDate(control.evidenceFrom) })}
                    </span>
                  )}
                  <span className="ml-auto font-medium">{percent(control.share)}</span>
                </li>
              ))}
            </ul>
            <p className="font-medium">{t('residualControls.theWeakestCounts', { percent: percent(risk.share) })}</p>
            <p className="text-muted-foreground">
              {t('residualControls.itLowersTheLikelihoodTheImpact')}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
