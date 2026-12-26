import { useState } from 'react'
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
import { packToApply, uploadedPackToApply, type PackToApply } from '@/features/libraries/lib/where-to-apply'

export function Libraries() {
  const { isAdmin } = useWorkspace()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') === 'imported' ? 'imported' : 'catalog'
  const [dialog, setDialog] = useState<'upload' | 'add' | null>(null)
  const [applying, setApplying] = useState<PackToApply | null>(null)

  const showTab = (tab: string) => setSearchParams(tab === 'catalog' ? {} : { tab })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Libraries</h1>
        <p className="text-muted-foreground">
          Library packs, and the entries your organization adds.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={showTab} activationMode="manual">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="catalog">Catalog</TabsTrigger>
            <TabsTrigger value="imported">Imported</TabsTrigger>
          </TabsList>
          {isAdmin && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDialog('upload')}>
                <Upload className="mr-1 h-4 w-4" />
                Upload pack
              </Button>
              <Button onClick={() => setDialog('add')}>
                <Plus className="mr-1 h-4 w-4" />
                Add
              </Button>
            </div>
          )}
        </div>

        <TabsContent value="catalog" className="mt-6">
          <CatalogView onImported={(result) => setApplying(packToApply(result))} />
        </TabsContent>

        <TabsContent value="imported" className="mt-6">
          <ImportedView />
        </TabsContent>
      </Tabs>

      {dialog === 'upload' && (
        <UploadPackDialog
          onImported={async (result) => {
            showTab('imported')
            setApplying(await uploadedPackToApply(result))
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'add' && <AddEntryDialog onClose={() => setDialog(null)} />}
      {applying && <WhereToApplyDialog pack={applying} onClose={() => setApplying(null)} />}
    </div>
  )
}
