import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Plus, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { AddEntryDialog } from '@/features/libraries/components/AddEntryDialog'
import { CatalogView } from '@/features/libraries/components/CatalogView'
import { ImportedView } from '@/features/libraries/components/ImportedView'
import { UploadPackDialog } from '@/features/libraries/components/UploadPackDialog'
import { WhereToApplyDialog } from '@/features/libraries/components/WhereToApplyDialog'
import type { PackToApply } from '@/features/libraries/types/packs'

export function Libraries() {
  const { t } = useTranslation(['libraries', 'common'])
  const { isAdmin } = useWorkspace()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') === 'imported' ? 'imported' : 'catalog'
  const [dialog, setDialog] = useState<'upload' | 'add' | null>(null)
  const [applying, setApplying] = useState<PackToApply[] | null>(null)

  const showTab = (tab: string) => setSearchParams(tab === 'catalog' ? {} : { tab })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t('libraries.libraries')}</h1>
        <p className="text-muted-foreground">
          {t('libraries.libraryPacksAndTheEntriesYour')}
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={showTab} activationMode="manual">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="catalog">{t('libraries.catalog')}</TabsTrigger>
            <TabsTrigger value="imported">{t('libraries.imported')}</TabsTrigger>
          </TabsList>
          {isAdmin && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDialog('upload')}>
                <Upload className="mr-1 h-4 w-4" />
                {t('libraries.uploadPack')}
              </Button>
              <Button onClick={() => setDialog('add')}>
                <Plus className="mr-1 h-4 w-4" />
                {t('common:add')}
              </Button>
            </div>
          )}
        </div>

        <TabsContent value="catalog" className="mt-6">
          <CatalogView onImported={(result) => setApplying(result.toApply)} />
        </TabsContent>

        <TabsContent value="imported" className="mt-6">
          <ImportedView />
        </TabsContent>
      </Tabs>

      {dialog === 'upload' && (
        <UploadPackDialog
          onImported={(result) => {
            showTab('imported')
            setApplying(result.toApply)
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'add' && <AddEntryDialog onClose={() => setDialog(null)} />}
      {applying && <WhereToApplyDialog packs={applying} onClose={() => setApplying(null)} />}
    </div>
  )
}
