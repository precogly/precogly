import { useTranslation } from 'react-i18next'
import { Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { copyText } from '@/features/organization/components/copy-text'

/** Copies the link to one record, or to a list with its filters. */
export function CopyLinkButton({
  path = `${window.location.pathname}${window.location.search}`,
}: {
  /** Such as /controls/C9. Without it: the page that is open. */
  path?: string
}) {
  const { t } = useTranslation()
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => copyText(`${window.location.origin}${path}`)}
    >
      <Link2 className="mr-1 h-4 w-4" />
      {t('copyLinkButton.copyLink')}
    </Button>
  )
}
