import { useState, useMemo, useEffect } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Info, Package, Search, WifiOff, X } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ApiError } from '@/lib/api'
import { PreviewPackDialog } from './PreviewPackDialog'
import { ImportPackDialog } from './ImportPackDialog'
import { ValidationWarningsDialog, type FailedImportSummary } from './ValidationWarningsDialog'
import { CatalogPackCard } from './CatalogPackCard'
import { PacksLoadingNotice } from './PacksLoadingNotice'
import {
  useAvailablePacksFromSource,
  useImportSinglePack,
  useValidatePack,
  usePacks,
  type ImportResult,
} from '@/features/libraries/api/packs'
import type { ValidationResult } from '@/features/libraries/types/packs'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import type { UnifiedPack } from './unified-pack'
import { byPackType } from '../lib/pack-types'
import {
  noResponseMessage,
  PACK_STATUS_LABELS,
  buildUnifiedPacks,
  catalogSourceInfo,
  dependenciesImportedLine,
  fullVersionOf,
  importFailureLines,
  isImportFailureBody,
  isNoUsableResponse,
  matchesStatus,
  packSourceUrl,
  showCatalogUnreachableNotice,
  showDemoContentNotice,
  sortPacksForList,
  type PackStatusFilter,
} from './pack-list-helpers'

export function CatalogView({ onImported }: { onImported: (result: ImportResult) => void }) {
  const { t } = useTranslation(['libraries', 'common'])
  const { canImportPacks } = useWorkspace()
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [statusFilter, setStatusFilter] = useState<PackStatusFilter>('all')
  const [catalogNoticeDismissed, setCatalogNoticeDismissed] = useState(false)
  const [previewPackId, setPreviewPackId] = useState<number | null>(null)
  const [previewPackPath, setPreviewPackPath] = useState<string | null>(null)
  const [previewIsCatalogPack, setPreviewIsCatalogPack] = useState(false)
  const [previewSourceLink, setPreviewSourceLink] = useState<{ label: string; url: string } | null>(null)
  const [previewDialogOpen, setPreviewDialogOpen] = useState(false)
  const [importingSlug, setImportingSlug] = useState<string | null>(null)
  const [installDialogPack, setInstallDialogPack] = useState<UnifiedPack | null>(null)
  // Validation dialog state
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null)
  const [validationDialogOpen, setValidationDialogOpen] = useState(false)
  const [validationPackSlug, setValidationPackSlug] = useState<string | null>(null)
  // What was ticked in the import dialog, resent with "Import anyway".
  const [validationAlsoImport, setValidationAlsoImport] = useState<string[]>([])
  const [failedImport, setFailedImport] = useState<FailedImportSummary | null>(null)
  const [validationProgressLine, setValidationProgressLine] = useState<string | null>(null)

  const { data: dbPacks, isLoading: isLoadingDb } = usePacks()
  const { data: sourcePacks, isLoading: isLoadingSource } = useAvailablePacksFromSource()

  const importMutation = useImportSinglePack()
  const validateMutation = useValidatePack()
  const [validatingSlug, setValidatingSlug] = useState<string | null>(null)

  // Search once the person stops typing.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim().toLowerCase()), 300)
    return () => clearTimeout(timer)
  }, [searchInput])

  // Every pack, unfiltered: the import dialog walks dependencies over it, and
  // the notices and "Full version" links look across it.
  const allPacks = useMemo(() => buildUnifiedPacks(sourcePacks?.packs, dbPacks), [sourcePacks, dbPacks])

  const visiblePacks = useMemo(
    () =>
      sortPacksForList(
        allPacks.filter(
          (pack) =>
            matchesStatus(pack, statusFilter) &&
            `${pack.name} ${pack.description}`.toLowerCase().includes(search)
        )
      ),
    [allPacks, search, statusFilter]
  )

  const catalogSource = catalogSourceInfo(sourcePacks)
  const catalogUnreachable = showCatalogUnreachableNotice(sourcePacks) && !catalogNoticeDismissed
  const showDemoNotice = showDemoContentNotice(sourcePacks, canImportPacks, allPacks)

  const handleShowFullVersion = (fullPack: UnifiedPack) => {
    setSearchInput(fullPack.name)
    setStatusFilter('all')
  }

  const packName = (slug: string) => allPacks.find((p) => p.slug === slug)?.name ?? slug

  const handleImportConfirm = async (pack: UnifiedPack, alsoImport: string[]) => {
    setImportingSlug(pack.slug)
    setInstallDialogPack(null)
    try {
      const result = await importMutation.mutateAsync({
        slug: pack.slug,
        alsoImport,
      })
      const dependencyCount = result.dependenciesImported?.length ?? 0
      const importedWhat =
        dependencyCount > 0
          ? t('catalogView.andMorePacks', { count: dependencyCount, name: pack.name })
          : pack.name
      onImported(result)
      if (result.warnings && result.warnings.length > 0) {
        toast.warning(
          t('catalogView.importedWithWarningS', { importedWhat, count: result.warnings.length }),
          {
            description:
              result.warnings.length > 1
                ? t('catalogView.firstWarningAndMore', {
                    warning: result.warnings[0],
                    count: result.warnings.length - 1,
                  })
                : result.warnings[0],
          }
        )
      } else {
        toast.success(t('catalogView.imported', { importedWhat }))
      }
    } catch (error: unknown) {
      if (isNoUsableResponse(error)) {
        toast.error(noResponseMessage())
        return
      }
      const apiError = error as ApiError

      // A dependency failed, or a download failed after some packs were imported.
      // Checked before the validation branch: its body nests the validation.
      if (isImportFailureBody(apiError.data)) {
        const failureBody = apiError.data
        const lines = importFailureLines(failureBody, allPacks)
        const summaryLines = [lines.imported, lines.failed, lines.notImported].filter(
          (line): line is string => line !== null
        )
        if (apiError.status === 502 || !failureBody.validation) {
          toast.error(failureBody.error ?? t('catalogView.importFailed'), { description: summaryLines.join(' ') })
          return
        }
        setValidationResult(failureBody.validation)
        setValidationPackSlug(null)
        setFailedImport({
          dependencyName: packName(failureBody.failedDependency ?? ''),
          lines: summaryLines,
        })
        setValidationDialogOpen(true)
        return
      }
      const errorData = apiError.data as Record<string, unknown>

      // Show validation dialog for both 422 (warnings) and 400 (errors from validation)
      if ((apiError.status === 422 || apiError.status === 400) && 'warningCount' in errorData) {
        setValidationResult(errorData as unknown as ValidationResult)
        setValidationPackSlug(pack.slug)
        setValidationAlsoImport(alsoImport)
        setFailedImport(null)
        setValidationProgressLine(dependenciesImportedLine(errorData, allPacks))
        setValidationDialogOpen(true)
        return
      }
      const message = (errorData.error ?? errorData.message) as string | undefined
      toast.error(message || t('catalogView.importFailed'))
    } finally {
      setImportingSlug(null)
    }
  }

  const handlePreview = (pack: UnifiedPack) => {
    if (pack.databaseId) {
      setPreviewPackId(pack.databaseId)
      setPreviewPackPath(null)
    } else {
      setPreviewPackId(null)
      setPreviewPackPath(pack.relativePath)
    }
    setPreviewIsCatalogPack(pack.source === 'catalog')
    setPreviewSourceLink(
      pack.source === 'catalog' && catalogSource
        ? { label: t('catalogView.packs', { name: catalogSource.name, relativePath: pack.relativePath }), url: packSourceUrl(catalogSource, pack.relativePath) }
        : null,
    )
    setPreviewDialogOpen(true)
  }

  const handleValidate = async (pack: UnifiedPack) => {
    setValidatingSlug(pack.slug)
    try {
      const result = await validateMutation.mutateAsync({ slug: pack.slug })
      if (result.errorCount > 0 || result.warningCount > 0) {
        setValidationResult(result)
        setValidationPackSlug(pack.slug)
        setValidationAlsoImport([])
        setFailedImport(null)
        setValidationDialogOpen(true)
      } else {
        toast.success(t('catalogView.validationPassedNoIssuesFound'))
      }
    } catch (error: unknown) {
      const message = error instanceof ApiError ? (error.data as { error?: string } | undefined)?.error : undefined
      toast.error(message ?? t('catalogView.validationRequestFailed'))
    } finally {
      setValidatingSlug(null)
    }
  }

  const isLoading = isLoadingDb || isLoadingSource

  return (
    <div className="space-y-6">
      {catalogUnreachable && (
        <Alert data-testid="catalog-unreachable-notice">
          <WifiOff />
          <AlertDescription className="flex items-start justify-between gap-2">
            <span>{t('catalogView.thePackLibraryCouldNotBe')}</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 w-6 p-0"
              onClick={() => setCatalogNoticeDismissed(true)}
              aria-label={t('catalogView.dismiss')}
            >
              <X className="h-4 w-4" />
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {showDemoNotice && (
        <Alert data-testid="demo-content-notice">
          <Info />
          <AlertDescription>{t('catalogView.youAreUsingDemoContentImport')}</AlertDescription>
        </Alert>
      )}

      {catalogSource && (
        <p className="text-sm text-muted-foreground" data-testid="catalog-source-line">
          <Trans
            t={t}
            i18nKey={
              catalogSource.onGitHub
                ? 'catalogView.fullPacksComeFromGitHub'
                : 'catalogView.fullPacksComeFrom'
            }
            values={{ name: catalogSource.name, release: catalogSource.release }}
            components={{
              source: catalogSource.releaseUrl ? (
                <a
                  href={catalogSource.releaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline underline-offset-2"
                />
              ) : (
                <span className="font-medium" />
              ),
            }}
          />
        </p>
      )}

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t('catalogView.searchPacks')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as PackStatusFilter)}>
          <SelectTrigger className="w-[170px]" data-testid="pack-status-filter">
            <SelectValue placeholder={t('common:status')} />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(PACK_STATUS_LABELS).map(([key, label]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <PacksLoadingNotice />
      ) : visiblePacks.length > 0 ? (
        byPackType(visiblePacks, (pack) => pack.packType).map((group) => (
          <section key={group.type} className="space-y-3" aria-label={group.heading}>
            <h2 className="text-lg font-semibold">
              {group.heading}{' '}
              <span className="font-normal text-muted-foreground">({group.packs.length})</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {group.packs.map((pack) => (
                <CatalogPackCard
                  key={pack.slug}
                  pack={pack}
                  onImport={setInstallDialogPack}
                  onPreview={handlePreview}
                  onValidate={handleValidate}
                  isImporting={importingSlug === pack.slug}
                  isValidating={validatingSlug === pack.slug}
                  canImport={canImportPacks}
                  fullVersionPack={fullVersionOf(pack, allPacks)}
                  onShowFullVersion={handleShowFullVersion}
                  catalogSource={catalogSource}
                />
              ))}
            </div>
          </section>
        ))
      ) : (
        <div className="text-center py-12">
          <Package className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-medium mb-2">{t('catalogView.noPacksFound')}</h3>
          <p className="text-muted-foreground">
            {search || statusFilter !== 'all'
              ? t('catalogView.tryAdjustingYourSearchOrFilters')
              : t('catalogView.noLibraryPacksAreAvailableYet')}
          </p>
        </div>
      )}

      <PreviewPackDialog
        packId={previewPackId}
        packPath={previewPackPath}
        isCatalogPack={previewIsCatalogPack}
        sourceLink={previewSourceLink}
        open={previewDialogOpen}
        onOpenChange={setPreviewDialogOpen}
      />

      {installDialogPack && (
        <ImportPackDialog
          pack={installDialogPack}
          allPacks={allPacks}
          catalogSource={catalogSource}
          onClose={() => setInstallDialogPack(null)}
          onConfirm={handleImportConfirm}
        />
      )}

      <ValidationWarningsDialog
        validationResult={validationResult}
        failedImport={failedImport}
        progressLine={validationProgressLine}
        open={validationDialogOpen}
        onOpenChange={(open) => {
          setValidationDialogOpen(open)
          if (!open) {
            setValidationResult(null)
            setValidationPackSlug(null)
            setFailedImport(null)
            setValidationProgressLine(null)
          }
        }}
        onImportAnyway={
          validationPackSlug
            ? async () => {
                try {
                  const result = await importMutation.mutateAsync({
                    slug: validationPackSlug,
                    skipValidation: true,
                    alsoImport: validationAlsoImport,
                  })
                  setValidationDialogOpen(false)
                  setValidationResult(null)
                  setValidationPackSlug(null)
                  onImported(result)
                  if (result.warnings && result.warnings.length > 0) {
                    toast.warning(
                      t('catalogView.importedWithWarnings', { count: result.warnings.length }),
                      { description: result.warnings[0] }
                    )
                  } else {
                    toast.success(t('catalogView.importedNamed', { packName: result.packName }))
                  }
                } catch {
                  toast.error(t('catalogView.importFailed'))
                }
              }
            : undefined
        }
        isImporting={importMutation.isPending}
      />
    </div>
  )
}
