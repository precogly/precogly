/**
 * AI settings page — two tabs for one organization's AI configuration:
 *   - Providers: manage "bring your own model" endpoints (one default is used by
 *     AI features; the rest are ready-to-switch alternatives). The API key is
 *     write-only — the form never shows the stored key, only offers to replace
 *     it, and "Test connection" probes the endpoint server-side so the secret
 *     never comes back to the browser.
 *   - Usage: token/cost usage across the org's AI features (the "you spent $X on
 *     AI" report).
 */

import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import {
  useAIProviders,
  useCreateAIProvider,
  useUpdateAIProvider,
  useDeleteAIProvider,
  useTestAIProviderConnection,
} from '@/features/ai/api/aiProviders'
import type { AIProviderConfig } from '@/features/ai/types/aiProvider'
import { AIUsageReport } from '@/features/ai/components/AIUsageReport'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Plus, Pencil, Trash2, Loader2, Plug, Star } from 'lucide-react'

// Shape of the create/edit form. `apiKey` is always blank on open: for an edit we
// never load the stored key, and leaving it blank means "keep it".
interface ProviderForm {
  name: string
  baseUrl: string
  model: string
  requestTimeout: string
  apiKey: string
  removeApiKey: boolean
  isDefault: boolean
  enabled: boolean
}

const EMPTY_FORM: ProviderForm = {
  name: '',
  baseUrl: 'http://localhost:1234/v1',
  model: '',
  requestTimeout: '60',
  apiKey: '',
  removeApiKey: false,
  isDefault: false,
  enabled: true,
}

export function AIProviderSettings() {
  const { t } = useTranslation(['ai', 'common'])
  const { organization, isAdmin, isLoading: workspaceLoading } = useWorkspace()
  const { data: providers = [], isLoading: providersLoading } = useAIProviders(
    organization?.id
  )
  const createMutation = useCreateAIProvider()
  const updateMutation = useUpdateAIProvider()
  const deleteMutation = useDeleteAIProvider()
  const testMutation = useTestAIProviderConnection()

  // `editing` is the config being edited, or null for the create flow. The dialog
  // is open whenever `form` is non-null.
  const [form, setForm] = useState<ProviderForm | null>(null)
  const [editing, setEditing] = useState<AIProviderConfig | null>(null)
  // Which row's connection is currently being probed (for a per-row spinner).
  const [testingId, setTestingId] = useState<number | null>(null)

  if (workspaceLoading || providersLoading) {
    return <div>{t('common:loading')}</div>
  }

  if (!organization) {
    return <div>{t('aiProviderSettings.youAreNotPartOfAn')}</div>
  }

  if (!isAdmin) {
    return <div>{t('aiProviderSettings.onlyAdminsCanManageAiProviders')}</div>
  }

  const openCreate = () => {
    setEditing(null)
    setForm({ ...EMPTY_FORM })
  }

  const openEdit = (config: AIProviderConfig) => {
    setEditing(config)
    setForm({
      name: config.name,
      baseUrl: config.baseUrl,
      model: config.model,
      requestTimeout: String(config.requestTimeout),
      apiKey: '',
      removeApiKey: false,
      isDefault: config.isDefault,
      enabled: config.enabled,
    })
  }

  const closeDialog = () => {
    setForm(null)
    setEditing(null)
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  const handleSubmit = () => {
    if (!form || !form.name.trim()) return
    const timeout = parseInt(form.requestTimeout, 10)

    if (editing) {
      updateMutation.mutate(
        {
          id: editing.id,
          data: {
            name: form.name,
            baseUrl: form.baseUrl,
            model: form.model,
            requestTimeout: Number.isFinite(timeout) ? timeout : undefined,
            // Blank keeps the stored key unless removal is requested.
            apiKey: form.apiKey,
            removeApiKey: form.removeApiKey,
            isDefault: form.isDefault,
            enabled: form.enabled,
          },
        },
        {
          onSuccess: () => {
            toast.success(t('aiProviderSettings.providerUpdated'))
            closeDialog()
          },
          onError: () => toast.error(t('aiProviderSettings.couldNotUpdateProvider')),
        }
      )
    } else {
      createMutation.mutate(
        {
          organization: organization.id,
          name: form.name,
          baseUrl: form.baseUrl,
          model: form.model,
          requestTimeout: Number.isFinite(timeout) ? timeout : undefined,
          apiKey: form.apiKey || undefined,
          isDefault: form.isDefault,
          enabled: form.enabled,
        },
        {
          onSuccess: () => {
            toast.success(t('aiProviderSettings.providerAdded'))
            closeDialog()
          },
          onError: () => toast.error(t('aiProviderSettings.couldNotAddProvider')),
        }
      )
    }
  }

  const handleDelete = (config: AIProviderConfig) => {
    if (!confirm(t('aiProviderSettings.deleteTheProvider', { name: config.name }))) return
    deleteMutation.mutate(config.id, {
      onSuccess: () => toast.success(t('aiProviderSettings.providerDeleted')),
      onError: () => toast.error(t('aiProviderSettings.couldNotDeleteProvider')),
    })
  }

  const handleTest = (config: AIProviderConfig) => {
    setTestingId(config.id)
    testMutation.mutate(config.id, {
      onSuccess: (health) => {
        if (health.ok) {
          toast.success(`${config.name}: ${health.detail}`)
        } else {
          toast.error(`${config.name}: ${health.detail}`)
        }
      },
      onError: () => toast.error(t('aiProviderSettings.connectionTestFailed', { name: config.name })),
      onSettled: () => setTestingId(null),
    })
  }

  return (
    <Tabs defaultValue="providers" className="space-y-6">
      <TabsList>
        <TabsTrigger value="providers">{t('aiProviderSettings.providers')}</TabsTrigger>
        <TabsTrigger value="usage">{t('aiProviderSettings.usage')}</TabsTrigger>
      </TabsList>

      <TabsContent value="providers" className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{t('aiProviderSettings.aiProviders')}</CardTitle>
              <CardDescription>
                <Trans t={t} i18nKey="aiProviderSettings.connectToYourOwnAiModel" values={{ name: organization.name }} components={{ span: <span className="font-medium" /> }} />
              </CardDescription>
            </div>
            <Button onClick={openCreate}>
              <Plus className="mr-2 h-4 w-4" />
              {t('aiProviderSettings.addProvider')}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {providers.length === 0 ? (
            <p className="text-muted-foreground">
              {t('aiProviderSettings.noAiProvidersConfiguredAddOne')}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common:name')}</TableHead>
                  <TableHead>{t('aiProviderSettings.model')}</TableHead>
                  <TableHead>{t('aiProviderSettings.baseUrl')}</TableHead>
                  <TableHead>{t('aiProviderSettings.apiKey')}</TableHead>
                  <TableHead>{t('common:status')}</TableHead>
                  <TableHead className="w-32">{t('common:actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {providers.map((provider) => (
                  <TableRow key={provider.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        {provider.name}
                        {provider.isDefault && (
                          <Badge className="bg-blue-100 text-blue-800 gap-1 dark:bg-blue-950 dark:text-blue-300">
                            <Star className="h-3 w-3" />
                            {t('aiProviderSettings.default')}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{provider.model}</TableCell>
                    <TableCell className="text-muted-foreground max-w-[220px] truncate">
                      {provider.baseUrl}
                    </TableCell>
                    <TableCell>
                      {provider.hasApiKey ? (
                        <Badge className="bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300">{t('aiProviderSettings.set')}</Badge>
                      ) : (
                        <Badge className="bg-gray-100 text-gray-800 dark:bg-gray-950 dark:text-gray-300">{t('common:none')}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {provider.enabled ? (
                        <Badge className="bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300">{t('aiProviderSettings.enabled')}</Badge>
                      ) : (
                        <Badge className="bg-gray-100 text-gray-800 dark:bg-gray-950 dark:text-gray-300">{t('aiProviderSettings.disabled')}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title={t('aiProviderSettings.testConnection')}
                          onClick={() => handleTest(provider)}
                          disabled={testingId === provider.id}
                        >
                          {testingId === provider.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Plug className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title={t('common:edit')}
                          onClick={() => openEdit(provider)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          title={t('common:delete')}
                          onClick={() => handleDelete(provider)}
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!form} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? t('aiProviderSettings.editProvider') : t('aiProviderSettings.addProvider')}</DialogTitle>
            <DialogDescription>
              {t('aiProviderSettings.pointAnOpenAiCompatibleEndpointLm')}
            </DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="provider-name">{t('common:name')}</Label>
                <Input
                  id="provider-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={t('aiProviderSettings.eGLocalLmStudio')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="provider-base-url">{t('aiProviderSettings.baseUrl')}</Label>
                <Input
                  id="provider-base-url"
                  value={form.baseUrl}
                  onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                  placeholder="http://localhost:1234/v1"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="provider-model">{t('aiProviderSettings.model')}</Label>
                <Input
                  id="provider-model"
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  placeholder={t('aiProviderSettings.eGGptOss20b')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="provider-key">{t('aiProviderSettings.apiKey')}</Label>
                <Input
                  id="provider-key"
                  type="password"
                  value={form.apiKey}
                  disabled={form.removeApiKey}
                  onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                  placeholder={

                    form.removeApiKey
                      ? ''
                      : editing?.hasApiKey
                        ? t('aiProviderSettings.leaveBlankToKeepTheExisting')
                        : t('aiProviderSettings.optionalLocalServersUsuallyNeedNone')

                  }
                />
                {editing?.hasApiKey && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSaving}
                    onClick={() =>
                      setForm({
                        ...form,
                        apiKey: '',
                        removeApiKey: !form.removeApiKey,
                      })
                    }
                  >
                    {form.removeApiKey ? 'Undo removal' : 'Remove key'}
                  </Button>
                )}
                {form.removeApiKey && (
                  <p className="text-sm text-destructive" role="status">
                    The saved API key will be removed when you save.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="provider-timeout">{t('aiProviderSettings.requestTimeoutSeconds')}</Label>
                <Input
                  id="provider-timeout"
                  type="number"
                  min={1}
                  value={form.requestTimeout}
                  onChange={(e) => setForm({ ...form, requestTimeout: e.target.value })}
                  className="max-w-[140px]"
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="provider-default">{t('aiProviderSettings.defaultProvider')}</Label>
                  <p className="text-sm text-muted-foreground">
                    {t('aiProviderSettings.useThisEndpointForAiFeatures')}
                  </p>
                </div>
                <Switch
                  id="provider-default"
                  checked={form.isDefault}
                  onCheckedChange={(checked) => setForm({ ...form, isDefault: checked })}
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="provider-enabled">{t('aiProviderSettings.enabled')}</Label>
                  <p className="text-sm text-muted-foreground">
                    {t('aiProviderSettings.disabledProvidersAreKeptButNever')}
                  </p>
                </div>
                <Switch
                  id="provider-enabled"
                  checked={form.enabled}
                  onCheckedChange={(checked) => setForm({ ...form, enabled: checked })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog}>
              {t('common:cancel')}
            </Button>
            <Button onClick={handleSubmit} disabled={!form?.name.trim() || isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editing ? t('common:save') : t('common:add')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </TabsContent>

      <TabsContent value="usage">
        <AIUsageReport organizationId={organization.id} />
      </TabsContent>
    </Tabs>
  )
}
