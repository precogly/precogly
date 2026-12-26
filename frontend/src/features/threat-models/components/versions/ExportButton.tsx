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
  const download = async () => {
    try {
      const warnings = await exportCycloneDx(threatModelId, version)
      if (warnings.length > 0) {
        toast.warning('The export left some references out', { description: warnings.join('\n') })
      }
    } catch {
      toast.error('Could not export the threat model')
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="h-7 gap-1 px-2 text-xs"
      title="CycloneDX 2.0 TM-BOM"
      onClick={download}
    >
      <Download className="h-3 w-3" />
      {typeof version === 'number' ? `Export v${version}` : 'Export'}
    </Button>
  )
}
