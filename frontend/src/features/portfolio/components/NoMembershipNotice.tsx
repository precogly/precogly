import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/contexts/AuthContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'

export function NoMembershipNotice() {
  const { user } = useAuth()
  const { isAdmin } = useWorkspace()

  return (
    <Card className="mx-auto mt-10 max-w-lg">
      <CardContent className="space-y-4 text-center">
        <p>
          Nobody has added you to an organizational unit yet. Ask an Admin to add{' '}
          <strong>{user?.email}</strong>.
        </p>
        {isAdmin && (
          <Button asChild>
            <Link to="/settings/people">Open Settings &gt; People and access</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
