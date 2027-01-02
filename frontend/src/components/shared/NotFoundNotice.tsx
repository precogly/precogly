import { useTranslation } from 'react-i18next'

/** The same words when a record is missing and when it is out of reach, so a
 *  link never confirms that something exists. */
export function NotFoundNotice() {
  const { t } = useTranslation()
  return (
    <p className="py-10 text-center text-muted-foreground">
      {t('notFoundNotice.thisPageDoesntExistOrYou')}
    </p>
  )
}
