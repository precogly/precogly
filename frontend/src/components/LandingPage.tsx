import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, Github } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ThemeMenu } from '@/components/ThemeMenu'

const isGuestOnly = import.meta.env.VITE_GUEST_ONLY === 'true'

export function LandingPage() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-background px-4">
      <div className="flex flex-col items-center gap-8 max-w-md text-center">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <img src="/precogly-logo.png" alt={t('landingPage.precogly')} className="h-12 w-12 dark:hidden" />
          <img src="/precogly-dark.png" alt={t('landingPage.precogly')} className="hidden h-12 w-12 dark:block" />
          <h1 className="text-3xl font-bold">{t('landingPage.precogly')}</h1>
        </div>

        {/* Tagline */}
        <p className="text-lg text-muted-foreground">
          {t('landingPage.owaspPrecoglyIsTheOpenSource')}
        </p>

        {/* Action buttons */}
        <div className="flex flex-col gap-3 w-full">
          <Link to="/guest" className="w-full">
            <Button size="lg" className="w-full gap-2">
              {t('landingPage.startThreatModeling')}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <p className="text-xs text-muted-foreground">
            {t('landingPage.tryTheEditorNoSignUp')}
          </p>
          <p className="text-xs text-muted-foreground">
            <Trans t={t} i18nKey="landingPage.wantTheFullPlatformThreatLibraries" components={{ span: <span className="font-medium text-foreground" />, link: <a href="https://precogly.github.io/precogly/" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline" />, link2: <a href="mailto:vikramsnarayan@gmail.com" className="text-primary hover:underline" /> }} />
          </p>

          {!isGuestOnly && (
            <Link to="/login" className="w-full">
              <Button variant="outline" size="lg" className="w-full">
                {t('landingPage.signIn')}
              </Button>
            </Link>
          )}

          {!isGuestOnly && (
            <p className="text-sm text-muted-foreground">
              {t('landingPage.noAccountYetAskAnAdmin')}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-4 pt-4 text-sm text-muted-foreground">
          <a
            href="https://precogly.github.io/precogly/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 hover:text-foreground transition-colors"
          >
            <BookOpen className="h-4 w-4" />
            {t('landingPage.docs')}
          </a>
          <span className="text-border">|</span>
          <a
            href="https://github.com/precogly/precogly"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 hover:text-foreground transition-colors"
          >
            <Github className="h-4 w-4" />
            {t('landingPage.gitHub')}
          </a>
          <ThemeMenu />
        </div>
      </div>
    </div>
  )
}
