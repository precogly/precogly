import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { exportCycloneDx, type VersionRef } from '@/features/threat-models/api/versions'

export function ExportButton({
  threatModelId,
  version,
}: {
  threatModelId: string
  version?: VersionRef
}) {
  const { t } = useTranslation('threat-models')
  const download = async () => {
    try {
      const warnings = await exportCycloneDx(threatModelId, version)
      if (warnings.length > 0) {
        toast.warning(t('exportButton.theExportLeftSomeReferencesOut'), { description: warnings.join('\n') })
      }
    } catch {
      toast.error(t('exportButton.couldNotExportTheThreatModel'))
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="h-7 gap-1 px-2 text-xs"
      title={t('exportButton.cycloneDx20TmBom')}
      onClick={download}
    >
      <Download className="h-3 w-3" />
      {typeof version === 'number' ? t('exportButton.exportV', { version }) : t('exportButton.export')}
    </Button>
  )
}
