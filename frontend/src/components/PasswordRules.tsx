import { useTranslation } from 'react-i18next'

/** The server's password rules, shown before someone types one. */
export function PasswordRules() {
  const { t } = useTranslation('auth')
  return (
    <p className="text-xs text-muted-foreground">
      {t('passwordRules.atLeast8CharactersNotA')}
    </p>
  )
}
