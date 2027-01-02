/** The page behind an invitation link, signed in or not. */

import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loader2, Shield } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/AuthContext'
import {
  useAcceptInvitation,
  useInvitationDetails,
} from '@/features/organization/api/organizations'
import { FormError } from '@/features/organization/components/FormError'
import type { InvitationDetails } from '@/features/organization/types/organization'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'

export function AcceptInvitation() {
  const { t } = useTranslation('organization')
  const { token = '' } = useParams<{ token: string }>()
  const { user, isLoading: isCheckingSignIn } = useAuth()
  const { data, error, isLoading } = useInvitationDetails(token)

  if (isLoading || isCheckingSignIn) {
    return (
      <Frame>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
      </Frame>
    )
  }

  // The server's way to tell a used link from one that never worked.
  const isUsed = error instanceof ApiError && error.status === 410

  // Only without details: accepting makes a refetch fail, the link being used up.
  if (!data) {
    return (
      <Frame>
        {isUsed ? (
          <p className="text-center text-sm">{t('acceptInvitation.youveAlreadyUsedThisInvitation')}</p>
        ) : (
          <p role="alert" className="text-sm text-destructive text-center">
            {errorMessage(error, t('acceptInvitation.couldNotOpenThisInvitation'))}
          </p>
        )}
        <Button asChild className="w-full" variant={isUsed ? 'default' : 'outline'}>
          {user ? <Link to="/">{t('acceptInvitation.openPrecogly')}</Link> : <Link to="/login">{t('acceptInvitation.signIn')}</Link>}
        </Button>
      </Frame>
    )
  }

  return (
    <Frame>
      <p className="text-center text-sm text-muted-foreground">
        <Trans t={t} i18nKey="acceptInvitation.youreInvitedToAtAs" values={{ placeName: data.placeName, organizationName: data.organizationName, email: data.email }} components={{ strong: <strong className="text-foreground" /> }} />
      </p>
      <InvitationActions token={token} details={data} />
    </Frame>
  )
}

function InvitationActions({ token, details }: { token: string; details: InvitationDetails }) {
  const { t } = useTranslation('organization')
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const acceptInvitation = useAcceptInvitation()
  const firstPage = details.portfolioItem ? `/portfolio/${details.portfolioItem}` : '/'

  if (!user) {
    const query = new URLSearchParams({
      redirect: `/invite/${encodeURIComponent(token)}`,
      email: details.email,
      ...(details.portfolioItem && { item: String(details.portfolioItem) }),
    })
    return (
      <Button asChild className="w-full">
        {details.hasAccount ? (
          <Link to={`/login?${query}`}>{t('invitationActions.signIn')}</Link>
        ) : (
          <Link to={`/signup?${query}`}>{t('invitationActions.createAccount')}</Link>
        )}
      </Button>
    )
  }

  if (user.email.toLowerCase() !== details.email.toLowerCase()) {
    return (
      <div className="space-y-3 text-center">
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {t('invitationActions.youAreSignedInAsSign', { email: user.email, invitedEmail: details.email })}
        </p>
        <Button variant="outline" className="w-full" onClick={logout}>
          {t('invitationActions.signOut')}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <FormError error={acceptInvitation.error} />
      <Button
        className="w-full"
        disabled={acceptInvitation.isPending}
        onClick={() => acceptInvitation.mutate(token, { onSuccess: () => navigate(firstPage) })}
      >
        {acceptInvitation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {t('invitationActions.accept')}
      </Button>
    </div>
  )
}

function Frame({ children }: { children: ReactNode }) {
  const { t } = useTranslation('organization')
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex items-center justify-center gap-2 text-primary mb-4">
            <Shield className="h-8 w-8" />
            <span className="text-2xl font-bold">{t('frame.precogly')}</span>
          </div>
          <CardTitle>{t('frame.invitation')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">{children}</CardContent>
      </Card>
    </div>
  )
}
