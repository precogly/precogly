import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Check, Loader2, Plug } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDate } from '@/lib/format'
import {
  type AuthorizedApplication,
  useAuthorizedApplications,
  useRevokeApplication,
} from '../api/consent'

/** Lists the MCP clients that can act on the user's account, and revokes their access. */
export function AuthorizedApplicationsSettings() {
  const { t } = useTranslation(['oauth', 'common'])
  const { data, isLoading, isError } = useAuthorizedApplications()
  const revoke = useRevokeApplication()
  // The application whose revocation is waiting for confirmation.
  const [confirming, setConfirming] = useState<AuthorizedApplication | null>(null)

  function revokeConfirmed() {
    if (!confirming) return
    const { id, name } = confirming
    revoke.mutate(id, {
      onSuccess: () => toast.success(t('authorizedApps.revoked', { name })),
      onError: () => toast.error(t('authorizedApps.revokeError', { name })),
    })
    setConfirming(null)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('authorizedApps.title')}</CardTitle>
        <CardDescription>{t('authorizedApps.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        ) : isError ? (
          <p className="text-sm text-destructive">{t('authorizedApps.loadError')}</p>
        ) : !data?.length ? (
          <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
            <Plug className="h-8 w-8" />
            <p className="text-sm">{t('authorizedApps.empty')}</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground mb-2">
              {t('authorizedApps.grantedCount', { count: data.length })}
            </p>
            <ul className="divide-y">
              {data.map((application) => (
                <li key={application.id} className="flex items-start justify-between gap-4 py-4">
                  <div className="space-y-1">
                    {/* Chosen by the registering client; React renders it as text. */}
                    <p className="font-medium">{application.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {application.runsLocally
                        ? t('authorizedApps.runsLocally')
                        : t('authorizedApps.returnsTo', { host: application.redirectHost })}
                      {' · '}
                      {t('authorizedApps.addedOn', { date: formatDate(application.registeredAt) })}
                    </p>
                    <ul className="pt-1 space-y-0.5">
                      {application.scopes.map((scope) => (
                        <li key={scope.name} className="flex items-center gap-1.5 text-sm">
                          <Check className="h-3.5 w-3.5 text-muted-foreground" />
                          {scope.description}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={revoke.isPending}
                    onClick={() => setConfirming(application)}
                  >
                    {t('authorizedApps.revoke')}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('authorizedApps.revokeConfirmTitle', { name: confirming?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('authorizedApps.revokeConfirmDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={revokeConfirmed}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t('authorizedApps.revoke')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
