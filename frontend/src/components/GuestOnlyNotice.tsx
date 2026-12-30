import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function GuestOnlyNotice() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-background px-4">
      <div className="max-w-md text-center space-y-6">
        <h1 className="text-2xl font-bold">{t('guestOnlyNotice.signUpNotAvailable')}</h1>
        <p className="text-muted-foreground">
          <Trans t={t} i18nKey="guestOnlyNotice.guestModeDoesNotSupportSigning" components={{ link: <Link to="/guest" className="text-primary underline underline-offset-4" /> }} />
        </p>
        <p className="text-muted-foreground">
          <Trans t={t} i18nKey="guestOnlyNotice.toSetUpPrecoglyForYour" components={{ link: <a href="https://precogly.github.io/precogly/" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4" />, link2: <a href="https://github.com/precogly/precogly" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4" />, link3: <a href="mailto:vikramsnarayan@gmail.com" className="text-primary underline underline-offset-4" /> }} />
        </p>
        <Link to="/">
          <Button variant="outline" className="gap-1.5">
            <ArrowLeft className="h-4 w-4" />
            {t('guestOnlyNotice.backToHome')}
          </Button>
        </Link>
      </div>
    </div>
  )
}
