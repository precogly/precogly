import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/contexts/AuthContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'

export function NoMembershipNotice() {
  const { t } = useTranslation('portfolio')
  const { user } = useAuth()
  const { isAdmin } = useWorkspace()

  return (
    <Card className="mx-auto mt-10 max-w-lg">
      <CardContent className="space-y-4 text-center">
        <p>
          <Trans t={t} i18nKey="noMembershipNotice.nobodyHasAddedYouToAn" values={{ email: user?.email }} components={{ strong: <strong /> }} />
        </p>
        {isAdmin && (
          <Button asChild>
            <Link to="/settings/people">{t('noMembershipNotice.openSettingsPeopleAndAccess')}</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
