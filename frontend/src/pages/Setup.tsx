import { useState } from 'react'
import { Loader2, Shield } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { PasswordRules } from '@/components/PasswordRules'
import { ThemeMenu } from '@/components/ThemeMenu'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'

/** The first screen of a new install. Whoever fills it in becomes its first Admin. */
export function Setup({ onDone }: { onDone: () => void }) {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [problem, setProblem] = useState('')
  const [isClosed, setIsClosed] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setProblem('')
    setIsSaving(true)
    try {
      await api.post('/setup/', { email, name, password, organizationName })
      await login({ email, password })
      onDone()
    } catch (error) {
      setProblem(errorMessage(error))
      setIsClosed(error instanceof ApiError && error.status === 410)
      setIsSaving(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <div className="fixed right-3 top-3 z-20">
        <ThemeMenu />
      </div>
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex items-center justify-center gap-2 text-primary mb-4">
            <Shield className="h-8 w-8" />
            <span className="text-2xl font-bold">Precogly</span>
          </div>
          <CardTitle>Welcome to Precogly</CardTitle>
          <CardDescription>
            Create your account and your organization. You will be its first Admin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {problem && (
              <div
                role="alert"
                className="space-y-3 p-3 text-sm text-destructive bg-destructive/10 rounded-md"
              >
                <p>{problem}</p>
                {isClosed && (
                  <Button type="button" variant="outline" size="sm" onClick={onDone}>
                    Go to sign in
                  </Button>
                )}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="admin-email">Your email</Label>
              <Input
                id="admin-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                autoFocus
                required
              />
              <p className="text-xs text-muted-foreground">You sign in with it.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-name">Your name</Label>
              <Input
                id="admin-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                maxLength={255}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-password">Password</Label>
              <Input
                id="admin-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                required
              />
              <PasswordRules />
            </div>
            <div className="space-y-2">
              <Label htmlFor="organization-name">Organization name</Label>
              <Input
                id="organization-name"
                value={organizationName}
                onChange={(event) => setOrganizationName(event.target.value)}
                autoComplete="organization"
                maxLength={255}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
