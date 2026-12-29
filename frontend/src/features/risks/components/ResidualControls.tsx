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
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Residual: worked out, not typed</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {risk.methodology === 'manual' ? (
          <p>Rated by hand, so it is never recomputed: {risk.rationale}</p>
        ) : risk.countedControls.length === 0 ? (
          <p className="text-muted-foreground">
            No control counts yet, so the residual is the same as the inherent risk.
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
                      evidence from {formatDate(control.evidenceFrom)}
                    </span>
                  )}
                  <span className="ml-auto font-medium">{percent(control.share)}</span>
                </li>
              ))}
            </ul>
            <p className="font-medium">The weakest counts: {percent(risk.share)}</p>
            <p className="text-muted-foreground">
              It lowers the likelihood; the impact does not change. A control that is not
              implemented yet, or is failing, counts as 0%.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
