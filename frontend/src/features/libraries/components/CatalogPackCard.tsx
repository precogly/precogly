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
import type { UnifiedPack } from './unified-pack'
import { packTypeColors } from '../constants'
import type { CatalogSourceInfo } from './pack-list-helpers'
import { PackBadge } from './PackBadge'

export function CatalogPackCard({
  pack,
  onImport,
  onPreview,
  onValidate,
  isImporting,
  isValidating,
  isAdmin,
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
  isAdmin: boolean
  /** For a demo pack: its full version, when the list offers it. */
  fullVersionPack?: UnifiedPack | null
  onShowFullVersion?: (fullPack: UnifiedPack) => void
  /** Names the source in the Library repo badge's tooltip. */
  catalogSource?: CatalogSourceInfo | null
}) {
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
            <div className="flex items-center gap-1">
              <Badge
                variant="secondary"
                className={`text-xs ${packTypeColors[pack.packType] || 'bg-muted text-muted-foreground'}`}
              >
                {pack.packType}
              </Badge>
              {pack.isDemo && (
                <Badge variant="outline" className="text-xs" data-testid="demo-pack-badge">
                  Demo
                </Badge>
              )}
              {pack.source && (
                <span
                  data-testid="pack-source-badge"
                  title={
                    pack.source === 'catalog' && catalogSource
                      ? `From ${catalogSource.name}, release ${catalogSource.release}`
                      : pack.source === 'bundled'
                        ? 'Bundled with this Precogly server'
                        : undefined
                  }
                >
                  <PackBadge packName={pack.source === 'catalog' ? 'Library repo' : 'Bundled'} />
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <p className="text-sm text-muted-foreground line-clamp-3">
        {pack.description || 'No description available'}
      </p>

      {sourceUnavailable && (
        <p className="text-xs text-muted-foreground" data-testid="source-not-available">
          Source not available. The pack's data stays in use; its files are not on this server.
        </p>
      )}

      {pack.isImported && (
        <p className="text-xs text-muted-foreground" data-testid="imported-versions">
          Imported: {pack.importedVersions.join(', ')}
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
            Full version: {fullVersionPack.name}
          </button>
        </p>
      )}

      {pack.dependsOn.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Depends on: {pack.dependsOn.map((d) => d.name).join(', ')}
        </p>
      )}

      <div className="flex items-center justify-between pt-2 border-t">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onPreview(pack)}
            title="Preview pack contents"
          >
            <Eye className="h-4 w-4 mr-1" />
            Preview
          </Button>
          {isAdmin && onValidate && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onValidate(pack)}
              disabled={isValidating}
              title="Validate pack references"
            >
              {isValidating ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <ShieldCheck className="h-4 w-4 mr-1" />
              )}
              Validate
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {pack.isNewer && (
            <Badge variant="outline" className="text-amber-700 border-amber-600 dark:text-amber-300" data-testid="newer-version-badge">
              Newer version
            </Badge>
          )}
          {pack.isInDatabase ? (
            <Badge variant="outline" className="text-green-600 border-green-600 dark:text-green-400">
              <Check className="mr-1 h-3 w-3" />
              Imported
            </Badge>
          ) : isAdmin ? (
            <Button size="sm" onClick={() => onImport(pack)} disabled={isImporting} data-testid="import-button">
              {isImporting ? (
                <Loader2 className="mr-2 h-3 w-3 animate-spin" />
              ) : (
                <Download className="mr-2 h-3 w-3" />
              )}
              {isImporting ? 'Importing...' : pack.isImported ? `Import ${pack.version}` : 'Import'}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
