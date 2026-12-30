import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Plus, Search, FileText } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { useCreateAnalysisComponent, useComponentLibrary, useZones } from '@/features/threat-models/api/components'
import { useThreatModel } from '@/features/threat-models/api/threat-models'
import { COMPONENT_KINDS, type ComponentKind } from '@/types/domain'

const COMPONENT_CATEGORIES = [
  { value: 'process', get label() { return i18n.t('dfd-editor:componentCategories.process') } },
  { value: 'datastore', get label() { return i18n.t('dfd-editor:componentCategories.datastore') } },
  { value: 'external_human_actor', get label() { return i18n.t('dfd-editor:componentCategories.externalHumanActor') } },
  { value: 'external_system_actor', get label() { return i18n.t('dfd-editor:componentCategories.externalSystemActor') } },
]

interface AddCustomComponentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  threatModelId: string
  /** Blueprint selected on the page; falls back to the model's first blueprint. */
  blueprintId?: number
  onSuccess?: () => void
}

export function AddCustomComponentDialog({
  open,
  onOpenChange,
  threatModelId,
  blueprintId: selectedBlueprintId,
  onSuccess,
}: AddCustomComponentDialogProps) {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const [activeTab, setActiveTab] = useState<'library' | 'custom'>('library')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedLibraryId, setSelectedLibraryId] = useState<number | null>(null)

  // Custom component fields
  const [customName, setCustomName] = useState('')
  const [customCategory, setCustomCategory] = useState('')
  const [selectedZone, setSelectedZone] = useState<string>('')
  // Kind (plan 11.11 "Component" row): empty defaults from the category.
  const [selectedKind, setSelectedKind] = useState<string>('default')

  // Fetch component library and zones
  const { data: componentLibrary, isLoading } = useComponentLibrary(threatModelId)
  const { data: threatModel } = useThreatModel(threatModelId)
  const blueprintId = selectedBlueprintId ?? threatModel?.blueprints?.[0]?.id
  const { data: trustZones } = useZones({ blueprint: blueprintId })
  const createComponent = useCreateAnalysisComponent()

  const filteredLibrary = componentLibrary?.filter((cl) => {
    const query = searchQuery.toLowerCase()
    return (
      cl.name.toLowerCase().includes(query) ||
      cl.category.toLowerCase().includes(query) ||
      (cl.provider?.toLowerCase().includes(query) ?? false)
    )
  }) ?? []

  const selectedLibraryItem = componentLibrary?.find((cl) => cl.id === selectedLibraryId)

  const handleAddFromLibrary = () => {
    if (!selectedLibraryId || !selectedLibraryItem || blueprintId === undefined) return

    createComponent.mutate(
      {
        name: selectedLibraryItem.name,
        category: selectedLibraryItem.category,
        componentLibrary: selectedLibraryId,
        blueprint: blueprintId,
        zone: selectedZone && selectedZone !== 'none' ? parseInt(selectedZone, 10) : null,
        kind: selectedKind === 'default' ? '' : (selectedKind as ComponentKind),
      },
      {
        onSuccess: () => {
          onSuccess?.()
          onOpenChange(false)
          resetForm()
        },
      }
    )
  }

  const handleAddCustom = () => {
    if (!customName.trim() || !customCategory || blueprintId === undefined) return

    createComponent.mutate(
      {
        name: customName,
        category: customCategory,
        componentLibrary: null,
        blueprint: blueprintId,
        zone: selectedZone && selectedZone !== 'none' ? parseInt(selectedZone, 10) : null,
        kind: selectedKind === 'default' ? '' : (selectedKind as ComponentKind),
      },
      {
        onSuccess: () => {
          onOpenChange(false)
          resetForm()
          onSuccess?.()
        },
      }
    )
  }

  const resetForm = () => {
    setSearchQuery('')
    setSelectedLibraryId(null)
    setCustomName('')
    setCustomCategory('')
    setSelectedZone('')
    setSelectedKind('default')
    setActiveTab('library')
  }

  const kindSelect = (id: string) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{t('addCustomComponentDialog.kind')}</Label>
      <Select value={selectedKind} onValueChange={setSelectedKind}>
        <SelectTrigger id={id}>
          <SelectValue placeholder={t('addCustomComponentDialog.defaultFromTheCategory')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="default">{t('addCustomComponentDialog.defaultFromTheCategory')}</SelectItem>
          {COMPONENT_KINDS.map((kind) => (
            <SelectItem key={kind.value} value={kind.value}>
              {kind.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  const isSubmitting = createComponent.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('addCustomComponentDialog.addComponentForAnalysis')}</DialogTitle>
          <DialogDescription>
            {t('addCustomComponentDialog.addAComponentThatExistsOutside')}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'library' | 'custom')}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="library">{t('addCustomComponentDialog.fromLibrary')}</TabsTrigger>
            <TabsTrigger value="custom">{t('addCustomComponentDialog.customComponent')}</TabsTrigger>
          </TabsList>

          <TabsContent value="library" className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t('addCustomComponentDialog.searchComponents')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>

            <ScrollArea className="h-[300px] border rounded-md">
              {isLoading ? (
                <div className="p-4 text-center text-muted-foreground">{t('addCustomComponentDialog.loadingComponents')}</div>
              ) : filteredLibrary.length === 0 ? (
                <div className="p-4 text-center text-muted-foreground">
                  {searchQuery ? t('addCustomComponentDialog.noComponentsMatchYourSearch') : t('addCustomComponentDialog.noComponentsAvailableInLibrary')}
                </div>
              ) : (
                <div className="p-2 space-y-1">
                  {filteredLibrary.map((cl) => (
                    <button
                      key={cl.id}
                      onClick={() => setSelectedLibraryId(cl.id)}
                      className={cn(
                        'w-full text-left p-3 rounded-md transition-colors',
                        selectedLibraryId === cl.id
                          ? 'bg-primary/10 border border-primary'
                          : 'hover:bg-muted'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{cl.name}</p>
                          {cl.provider && (
                            <p className="text-sm text-muted-foreground">
                              {cl.provider}
                            </p>
                          )}
                        </div>
                        <span className="text-xs px-2 py-1 rounded-full bg-muted shrink-0 capitalize">
                          {cl.category.replace('_', ' ')}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>

            {selectedLibraryItem && (
              <div className="p-3 bg-muted/50 rounded-md">
                <Label className="text-xs text-muted-foreground">{t('addCustomComponentDialog.selectedComponent')}</Label>
                <p className="font-medium">{selectedLibraryItem.name}</p>
                <p className="text-sm text-muted-foreground capitalize">
                  {t('addCustomComponentDialog.category', { replaceValue: selectedLibraryItem.category.replace('_', ' ') })}
                </p>
              </div>
            )}

            {kindSelect('library-kind')}

            {/* Trust Zone selector for library tab */}
            <div className="space-y-2">
              <Label htmlFor="library-trust-zone">{t('addCustomComponentDialog.trustZone')}</Label>
              <Select value={selectedZone} onValueChange={setSelectedZone}>
                <SelectTrigger id="library-trust-zone">
                  <SelectValue placeholder={t('addCustomComponentDialog.noneNoTrustZone')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('common:none')}</SelectItem>
                  {trustZones?.map((zone) => (
                    <SelectItem key={zone.id} value={String(zone.id)}>
                      {zone.trustLevel !== null
                        ? t('addCustomComponentDialog.zoneWithTrustLevel', {
                            name: zone.name,
                            trustLevel: zone.trustLevel,
                          })
                        : zone.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </TabsContent>

          <TabsContent value="custom" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="custom-component-name">{t('addCustomComponentDialog.componentName')}</Label>
              <Input
                id="custom-component-name"
                placeholder={t('addCustomComponentDialog.enterComponentName')}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="custom-component-category">{t('addCustomComponentDialog.categoryRequired')}</Label>
              <Select value={customCategory} onValueChange={setCustomCategory}>
                <SelectTrigger id="custom-component-category">
                  <SelectValue placeholder={t('addCustomComponentDialog.selectCategory')} />
                </SelectTrigger>
                <SelectContent>
                  {COMPONENT_CATEGORIES.map((cat) => (
                    <SelectItem key={cat.value} value={cat.value}>
                      {cat.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {kindSelect('custom-kind')}

            {/* Trust Zone selector for custom tab */}
            <div className="space-y-2">
              <Label htmlFor="custom-trust-zone">{t('addCustomComponentDialog.trustZone')}</Label>
              <Select value={selectedZone} onValueChange={setSelectedZone}>
                <SelectTrigger id="custom-trust-zone">
                  <SelectValue placeholder={t('addCustomComponentDialog.noneNoTrustZone')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('common:none')}</SelectItem>
                  {trustZones?.map((zone) => (
                    <SelectItem key={zone.id} value={String(zone.id)}>
                      {zone.trustLevel !== null
                        ? t('addCustomComponentDialog.zoneWithTrustLevel', {
                            name: zone.name,
                            trustLevel: zone.trustLevel,
                          })
                        : zone.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-md text-sm text-muted-foreground">
              <FileText className="h-4 w-4 shrink-0" />
              <p>
                {t('addCustomComponentDialog.customComponentsAreForAnalysisOnly')}
              </p>
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common:cancel')}
          </Button>
          {activeTab === 'library' ? (
            <Button
              onClick={handleAddFromLibrary}
              disabled={!selectedLibraryId || isSubmitting}
            >
              <Plus className="h-4 w-4 mr-2" />
              {t('addCustomComponentDialog.addComponent')}
            </Button>
          ) : (
            <Button
              onClick={handleAddCustom}
              disabled={!customName.trim() || !customCategory || isSubmitting}
            >
              <Plus className="h-4 w-4 mr-2" />
              {t('addCustomComponentDialog.addCustomComponent')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
