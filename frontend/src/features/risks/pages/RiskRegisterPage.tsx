import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { useAuth } from '@/contexts/AuthContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useOrgUnits, useScope } from '@/features/organization/api/organizations'
import { ListState } from '@/features/organization/components/ListState'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import { ScopeSelector } from '@/features/portfolio/components/ScopeSelector'
import { itemsInScope, usableScope } from '@/features/portfolio/lib/scope'
import { errorMessage } from '@/lib/error-message'
import { ownerLabel } from '@/lib/owner-label'
import { SEVERITIES, SEVERITY_LABELS, type Severity } from '@/types/severity'
import { downloadFile } from '../api/download'
import { useRisks } from '../api/risks'
import { RegisterTable } from '../components/RegisterTable'
import {
  exportPath,
  filterRisks,
  readFilters,
  readLinkScope,
  registerLink,
  writeFilters,
  type RegisterFilters,
} from '../lib/register-filters'

const ANY = 'any'

export function RiskRegisterPage() {
  const { showsRisks, isLoading } = useWorkspace()
  if (isLoading) return <ListState />
  return showsRisks ? <RiskRegister /> : <NotFoundNotice />
}

function RiskRegister() {
  const { t } = useTranslation(['risks', 'common'])
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const { user } = useAuth()
  const risksQuery = useRisks('all')
  const itemsQuery = usePortfolioItems()
  const { data: orgUnits = [], isLoading: orgUnitsLoading } = useOrgUnits()
  const { data: savedScope, isLoading: scopeLoading } = useScope()
  const scope = usableScope(readLinkScope(params) ?? savedScope, orgUnits)

  // A scope chosen here replaces the one the link came with.
  const previousSaved = useRef(savedScope)
  useEffect(() => {
    const before = previousSaved.current
    previousSaved.current = savedScope
    if (!before || !savedScope || before === savedScope) return
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('scope')
        next.delete('sub_ous')
        return next
      },
      { replace: true }
    )
  }, [savedScope, setParams])

  const setFilters = (change: Partial<RegisterFilters>) =>
    setParams(writeFilters(params, { ...filters, ...change }), { replace: true })

  const allRisks = risksQuery.data ?? []
  const inScope = new Set(
    itemsInScope(itemsQuery.data ?? [], orgUnits, scope).map((item) => item.id)
  )
  const scopedRisks =
    scope.orgUnit === null ? allRisks : allRisks.filter((risk) => inScope.has(risk.portfolioItem))
  const risks = filterRisks(scopedRisks, filters, user?.pk)

  const owners = new Map<string, string>()
  for (const risk of allRisks) {
    if (risk.owner !== null) owners.set(String(risk.owner), ownerLabel(risk))
    else if (risk.ownerName) owners.set(risk.ownerName, risk.ownerName)
  }
  if (filters.owner && filters.owner !== 'me' && !owners.has(filters.owner)) {
    owners.set(filters.owner, filters.owner)
  }

  const loading = risksQuery.isLoading || itemsQuery.isLoading || orgUnitsLoading || scopeLoading
  const error = risksQuery.error ?? itemsQuery.error

  const exportCsv = () =>
    downloadFile(exportPath(filters, scope), 'risks.csv').catch((downloadError) =>
      toast.error(errorMessage(downloadError))
    )

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('riskRegister.riskRegister')}</h1>

      <div className="flex flex-wrap items-center gap-3">
        {orgUnits.length > 1 && <ScopeSelector orgUnits={orgUnits} scope={scope} />}
        <FilterSelect
          label={t('common:owner')}
          value={filters.owner}
          anyLabel={t('riskRegister.anyone')}
          choices={[['me', t('riskRegister.me')], ...owners]}
          onChange={(owner) => setFilters({ owner })}
        />
        <FilterSelect
          label={t('riskRegister.residual')}
          value={filters.residual}
          anyLabel={t('riskRegister.all')}
          choices={SEVERITIES.map((severity) => [severity, SEVERITY_LABELS[severity]])}
          onChange={(residual) => setFilters({ residual: residual as Severity | '' })}
        />
        <div className="flex items-center gap-2">
          <Checkbox
            id="above-target"
            checked={filters.aboveTarget}
            onCheckedChange={(checked) => setFilters({ aboveTarget: checked === true })}
          />
          <Label htmlFor="above-target" className="font-normal">
            {t('riskRegister.aboveTargetOnly')}
          </Label>
        </div>
        <div className="ml-auto flex gap-2">
          <CopyLinkButton path={registerLink(filters, scope)} />
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="mr-1 h-4 w-4" />
            {t('riskRegister.exportCsv')}
          </Button>
        </div>
      </div>

      <Card>
        <CardContent>
          {loading || error ? (
            <ListState error={error} />
          ) : risks.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('riskRegister.noRisksToShow')}</p>
          ) : (
            <RegisterTable risks={risks} />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function FilterSelect({
  label,
  value,
  anyLabel,
  choices,
  onChange,
}: {
  label: string
  value: string
  anyLabel: string
  choices: Array<readonly [string, string]>
  onChange: (value: string) => void
}) {
  return (
    <Select value={value || ANY} onValueChange={(next) => onChange(next === ANY ? '' : next)}>
      <SelectTrigger aria-label={label} className="w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>
          {label}: {anyLabel}
        </SelectItem>
        {choices.map(([choice, choiceLabel]) => (
          <SelectItem key={choice} value={choice}>
            {label}: {choiceLabel}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
