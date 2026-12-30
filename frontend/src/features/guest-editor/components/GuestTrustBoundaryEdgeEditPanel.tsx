import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { useReactFlow } from '@xyflow/react'
import { X, Trash2, ArrowLeftRight, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MultiSelectCombobox } from '@/components/ui/multi-select-combobox'
import type { DiagramNode, TrustBoundaryEdge } from '@/features/dfd-editor/types'
import {
  AUTHENTICATION_TYPES,
  AUTHORIZATION_TYPES,
  BOUNDARY_TYPES,
  NO_AUTHENTICATION,
  UNSPECIFIED_AUTHENTICATION,
  type BoundaryType,
} from '@/types/domain'
import { getBoundaryType, isAuthenticated } from '@/features/dfd-editor/lib/canvas-defaults'
import { normalizeAuthenticationSelection, normalizeExclusiveSelection } from '@/features/dfd-editor/lib/authentication-selection'
import { useGuestEditor } from '../context/GuestEditorContext'
import { GuestThreatSection } from './GuestThreatSection'

interface GuestTrustBoundaryEdgeEditPanelProps {
  edge: TrustBoundaryEdge
  onClose: () => void
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/**
 * The guest editor's side panel for a boundary (plan 11.9): boundary type,
 * the crossing requirements (authentication, authorization, validation,
 * logging, monitoring, rate limit), the token and logout settings and the
 * threat section. Writes the same canvas keys as the signed-in editor.
 */
export const GuestTrustBoundaryEdgeEditPanel = memo(function GuestTrustBoundaryEdgeEditPanel({
  edge,
  onClose,
}: GuestTrustBoundaryEdgeEditPanelProps) {
  const { t } = useTranslation(['guest-editor', 'common'])
  const { setEdges, getNodes } = useReactFlow()
  const guestEditor = useGuestEditor()

  const nodes = getNodes() as DiagramNode[]
  const sourceNode = nodes.find((node) => node.id === edge.source)
  const targetNode = nodes.find((node) => node.id === edge.target)
  const data = edge.data ?? {}
  const boundaryType = getBoundaryType(data)
  const authentication = stringList(data.authenticationMethods)
  const authorization = stringList(data.accessControlMethods)
  const label = typeof data.label === 'string' ? data.label : ''

  const updateEdgeData = (updates: Record<string, unknown>) => {
    setEdges((edges) =>
      edges.map((candidate) => (candidate.id === edge.id ? { ...candidate, data: { ...candidate.data, ...updates } } : candidate))
    )
  }

  const handleDelete = () => {
    guestEditor?.removeDiagramElements([edge.id])
    setEdges((edges) => edges.filter((candidate) => candidate.id !== edge.id))
    onClose()
  }

  const booleanField = (key: string, text: string) => (
    <label key={key} className="flex items-center gap-2 text-sm">
      <Checkbox checked={data[key] === true} onCheckedChange={(checked) => updateEdgeData({ [key]: checked === true })} />
      {text}
    </label>
  )

  const ttlField = (key: string, text: string) => (
    <div key={key} className="space-y-1">
      <Label htmlFor={`boundary-${key}`} className="text-xs">{text}</Label>
      <Input
        id={`boundary-${key}`}
        type="number"
        min={0}
        value={typeof data[key] === 'number' ? String(data[key]) : ''}
        onChange={(e) => {
          const value = e.target.value.trim()
          updateEdgeData({ [key]: value === '' ? undefined : Number.parseInt(value, 10) })
        }}
        placeholder={t('guestTrustBoundaryEdgeEditPanel.seconds')}
      />
    </div>
  )

  return (
    <div className="w-80 bg-background border-l h-full flex flex-col" data-testid="guest-boundary-panel">
      <div className="flex items-center justify-between p-4 border-b">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-orange-600 dark:text-orange-400" />
          <span className="font-medium">{BOUNDARY_TYPES.find((entry) => entry.value === boundaryType)?.label ?? t('guestTrustBoundaryEdgeEditPanel.boundary')}</span>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="boundary-label">{t('common:name')}</Label>
          <Input
            id="boundary-label"
            value={label}
            onChange={(e) => updateEdgeData({ label: e.target.value })}
            placeholder={t('guestTrustBoundaryEdgeEditPanel.eGInternetEdge')}
          />
        </div>

        <div className="flex items-center gap-2 p-2 rounded-md bg-muted/50 text-sm">
          <span className="font-medium truncate">{sourceNode?.data?.label ? String(sourceNode.data.label) : edge.source}</span>
          <ArrowLeftRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <span className="font-medium truncate">{targetNode?.data?.label ? String(targetNode.data.label) : edge.target}</span>
        </div>

        <div className="space-y-2">
          <Label htmlFor="boundary-type">{t('guestTrustBoundaryEdgeEditPanel.boundaryType')}</Label>
          <Select value={boundaryType} onValueChange={(value) => updateEdgeData({ boundaryType: value as BoundaryType })}>
            <SelectTrigger id="boundary-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BOUNDARY_TYPES.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Separator />

        <div className="space-y-2">
          <Label>{t('guestTrustBoundaryEdgeEditPanel.authenticationToCross')}</Label>
          <p className="text-xs text-muted-foreground">
            {authentication.length === 0 ? t('guestTrustBoundaryEdgeEditPanel.notRecorded') : isAuthenticated(authentication) ? t('guestTrustBoundaryEdgeEditPanel.required') : t('guestTrustBoundaryEdgeEditPanel.notRequired')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant={authentication.includes(UNSPECIFIED_AUTHENTICATION) ? 'default' : 'outline'}
              size="sm"
              className="h-7 text-xs"
              onClick={() => updateEdgeData({ authenticationMethods: normalizeAuthenticationSelection(authentication, [...authentication, UNSPECIFIED_AUTHENTICATION]) })}
            >
              {t('guestTrustBoundaryEdgeEditPanel.requiredMethodNotSpecified')}
            </Button>
            <Button
              type="button"
              variant={authentication.includes(NO_AUTHENTICATION) ? 'default' : 'outline'}
              size="sm"
              className="h-7 text-xs"
              onClick={() => updateEdgeData({ authenticationMethods: [NO_AUTHENTICATION] })}
            >
              {t('common:none')}
            </Button>
          </div>
          <MultiSelectCombobox
            options={AUTHENTICATION_TYPES.map((entry) => ({ value: entry.value, label: entry.label }))}
            selected={authentication}
            onChange={(selected) => updateEdgeData({ authenticationMethods: normalizeAuthenticationSelection(authentication, selected) })}
            placeholder={t('guestTrustBoundaryEdgeEditPanel.pickAuthenticationMethods')}
            searchPlaceholder={t('guestTrustBoundaryEdgeEditPanel.searchMethods')}
            allowCustom
          />
        </div>

        <div className="space-y-2">
          <Label>{t('guestTrustBoundaryEdgeEditPanel.authorizationToCross')}</Label>
          <MultiSelectCombobox
            options={AUTHORIZATION_TYPES.map((entry) => ({ value: entry.value, label: entry.label }))}
            selected={authorization}
            onChange={(selected) => updateEdgeData({ accessControlMethods: normalizeExclusiveSelection(authorization, selected) })}
            placeholder={t('guestTrustBoundaryEdgeEditPanel.pickAuthorizationModels')}
            searchPlaceholder={t('guestTrustBoundaryEdgeEditPanel.searchModels')}
            allowCustom
          />
        </div>

        <div className="space-y-2">
          <Label>{t('guestTrustBoundaryEdgeEditPanel.crossingRequirements')}</Label>
          <div className="space-y-1.5">
            {booleanField('dataValidation', t('guestTrustBoundaryEdgeEditPanel.dataValidation'))}
            {booleanField('logging', t('guestTrustBoundaryEdgeEditPanel.logging'))}
            {booleanField('monitoring', t('guestTrustBoundaryEdgeEditPanel.monitoring'))}
          </div>
          <div className="space-y-1">
            <Label htmlFor="boundary-rate-limit" className="text-xs">{t('guestTrustBoundaryEdgeEditPanel.rateLimit')}</Label>
            <Input
              id="boundary-rate-limit"
              value={typeof data.rateLimit === 'string' ? data.rateLimit : ''}
              onChange={(e) => updateEdgeData({ rateLimit: e.target.value || undefined })}
              placeholder={t('guestTrustBoundaryEdgeEditPanel.eG100RequestsPerSecond')}
            />
          </div>
        </div>

        <Separator />

        <div className="space-y-2">
          <Label>{t('guestTrustBoundaryEdgeEditPanel.sessionManagement')}</Label>
          <div className="space-y-1.5">
            {booleanField('accessTokenExpires', t('guestTrustBoundaryEdgeEditPanel.accessTokenExpires'))}
            {data.accessTokenExpires === true && ttlField('accessTokenTtl', t('guestTrustBoundaryEdgeEditPanel.accessTokenLifetime'))}
            {booleanField('hasRefreshToken', t('guestTrustBoundaryEdgeEditPanel.refreshTokenIssued'))}
            {data.hasRefreshToken === true && booleanField('refreshTokenExpires', t('guestTrustBoundaryEdgeEditPanel.refreshTokenExpires'))}
            {data.hasRefreshToken === true && data.refreshTokenExpires === true && ttlField('refreshTokenTtl', t('guestTrustBoundaryEdgeEditPanel.refreshTokenLifetime'))}
            {booleanField('canUserLogout', t('guestTrustBoundaryEdgeEditPanel.userCanLogOut'))}
            {booleanField('canSystemLogout', t('guestTrustBoundaryEdgeEditPanel.systemCanEndTheSession'))}
          </div>
        </div>

        <Separator />
        <GuestThreatSection target={{ id: edge.id, type: 'boundary' }} targetName={label || t('guestTrustBoundaryEdgeEditPanel.boundary')} />
      </div>

      <div className="p-4 border-t">
        <Button variant="destructive" className="w-full" onClick={handleDelete}>
          <Trash2 className="h-4 w-4 mr-2" />
          {t('guestTrustBoundaryEdgeEditPanel.deleteBoundary')}
        </Button>
      </div>
    </div>
  )
})
