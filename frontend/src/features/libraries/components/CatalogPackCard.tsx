import { useTranslation } from 'react-i18next'
import {
  Package,
  Loader2,
  Eye,
  Check,
  Download,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { countsOf, type UnifiedPack } from './unified-pack'
import { packLabel } from '../lib/pack-types'
import type { CatalogSourceInfo } from './pack-list-helpers'
import { PackBadge } from './PackBadge'

export function CatalogPackCard({
  pack,
  onImport,
  onPreview,
  onValidate,
  isImporting,
  isValidating,
  canImport,
  fullVersionPack = null,
  onShowFullVersion,
  catalogSource = null,
}: {
  pack: UnifiedPack
  onImport: (pack: UnifiedPack) => void
  onPreview: (pack: UnifiedPack) => void
  onValidate?: (pack: UnifiedPack) => void
  isImporting: boolean
  isValidating?: boolean
  canImport: boolean
  /** For a demo pack: its full version, when the list offers it. */
  fullVersionPack?: UnifiedPack | null
  onShowFullVersion?: (fullPack: UnifiedPack) => void
  /** Names the source in the Library repo badge's tooltip. */
  catalogSource?: CatalogSourceInfo | null
}) {
  const { t } = useTranslation('libraries')
  // Imported earlier, but no copy of its files is offered any more.
  const sourceUnavailable = pack.isInDatabase && !pack.relativePath
  return (
    <div className="border rounded-lg p-4 space-y-3 hover:border-primary/50 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-muted rounded-lg">
            <Package className="h-5 w-5 text-muted-foreground" />
          </div>
          <div>
            <h3 className="font-semibold">{pack.name}</h3>
            <p className="text-xs text-muted-foreground">{pack.version}</p>
            <p className="text-xs text-muted-foreground" data-testid="pack-label">
              {packLabel(countsOf(pack))}
            </p>
            <div className="mt-1 flex items-center gap-1">
              {pack.isDemo && (
                <Badge variant="outline" className="text-xs" data-testid="demo-pack-badge">
                  {t('catalogPackCard.demo')}
                </Badge>
              )}
              {pack.source && (
                <span
                  data-testid="pack-source-badge"
                  title={
                    pack.source === 'catalog' && catalogSource
                      ? t('catalogPackCard.fromRelease', { name: catalogSource.name, release: catalogSource.release })
                      : pack.source === 'bundled'
                        ? t('catalogPackCard.bundledWithThisPrecoglyServer')
                        : undefined
                  }
                >
                  <PackBadge packName={pack.source === 'catalog' ? t('catalogPackCard.libraryRepo') : t('catalogPackCard.bundled')} />
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <p className="text-sm text-muted-foreground line-clamp-3">
        {pack.description || t('catalogPackCard.noDescriptionAvailable')}
      </p>

      {sourceUnavailable && (
        <p className="text-xs text-muted-foreground" data-testid="source-not-available">
          {t('catalogPackCard.sourceNotAvailableThePacksData')}
        </p>
      )}

      {pack.isImported && (
        <p className="text-xs text-muted-foreground" data-testid="imported-versions">
          {t('catalogPackCard.imported', { importedVersions: pack.importedVersions.join(', ') })}
        </p>
      )}

      {fullVersionPack && onShowFullVersion && (
        <p className="text-xs">
          <button
            type="button"
            className="text-primary underline-offset-2 hover:underline"
            onClick={() => onShowFullVersion(fullVersionPack)}
            data-testid="full-version-link"
          >
            {t('catalogPackCard.fullVersion', { name: fullVersionPack.name })}
          </button>
        </p>
      )}

      {pack.dependsOn.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t('catalogPackCard.needs', { map: pack.dependsOn.map((d) => d.name).join(', ') })}
        </p>
      )}

      <div className="flex items-center justify-between pt-2 border-t">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onPreview(pack)}
            title={t('catalogPackCard.previewPackContents')}
          >
            <Eye className="h-4 w-4 mr-1" />
            {t('catalogPackCard.preview')}
          </Button>
          {canImport && onValidate && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onValidate(pack)}
              disabled={isValidating}
              title={t('catalogPackCard.validatePackReferences')}
            >
              {isValidating ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <ShieldCheck className="h-4 w-4 mr-1" />
              )}
              {t('catalogPackCard.validate')}
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {pack.isNewer && (
            <Badge variant="outline" className="text-amber-700 border-amber-600 dark:text-amber-300" data-testid="newer-version-badge">
              {t('catalogPackCard.newerVersion')}
            </Badge>
          )}
          {pack.isInDatabase ? (
            <Badge variant="outline" className="text-green-600 border-green-600 dark:text-green-400">
              <Check className="mr-1 h-3 w-3" />
              {t('catalogPackCard.importedBadge')}
            </Badge>
          ) : canImport ? (
            <Button size="sm" onClick={() => onImport(pack)} disabled={isImporting} data-testid="import-button">
              {isImporting ? (
                <Loader2 className="mr-2 h-3 w-3 animate-spin" />
              ) : (
                <Download className="mr-2 h-3 w-3" />
              )}
              {isImporting ? t('catalogPackCard.importing') : pack.isImported ? t('catalogPackCard.import', { version: pack.version }) : t('catalogPackCard.importButton')}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
