import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Loader2, Shield } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, ApiError } from '@/lib/api'

interface SetupDefaults {
  organizationName: string
  adminEmail: string
}

/** The server's own words for a refused request. */
function messageFrom(error: unknown): string {
  if (!(error instanceof ApiError) || typeof error.data !== 'object' || !error.data) {
    return 'Could not reach the server. Try again.'
  }
  return Object.values(error.data).flat().join(' ')
}

/** The first page of a new server, opened from the link in its logs. */
export function Setup() {
  const { token = '' } = useParams()
  const { data, error, isLoading } = useQuery({
    queryKey: ['setup', token],
    queryFn: () => api.get<SetupDefaults>(`/setup/?token=${encodeURIComponent(token)}`),
    retry: false,
  })

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex items-center justify-center gap-2 text-primary mb-4">
            <Shield className="h-8 w-8" />
            <span className="text-2xl font-bold">Precogly</span>
          </div>
          <CardTitle>Set up your organization</CardTitle>
          <CardDescription>
            Name your organization and create your account. You will be its first admin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />}
          {error && (
            <div className="space-y-4 text-center">
              <p role="alert" className="text-sm text-destructive">
                {messageFrom(error)}
              </p>
              <Link to="/login" className="text-sm text-primary hover:underline">
                Go to sign in
              </Link>
            </div>
          )}
          {data && <SetupForm token={token} defaults={data} />}
        </CardContent>
      </Card>
    </div>
  )
}

function SetupForm({ token, defaults }: { token: string; defaults: SetupDefaults }) {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [organizationName, setOrganizationName] = useState(defaults.organizationName)
  const [name, setName] = useState('')
  const [email, setEmail] = useState(defaults.adminEmail)
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setErrorMessage('')
    setIsSaving(true)
    try {
      await api.post('/setup/', { token, organizationName, name, email, password })
      await login({ email, password })
      navigate('/', { replace: true })
    } catch (error) {
      setErrorMessage(messageFrom(error))
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {errorMessage && (
        <p role="alert" className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
          {errorMessage}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="organization-name">Organization name</Label>
        <Input
          id="organization-name"
          value={organizationName}
          onChange={(event) => setOrganizationName(event.target.value)}
          maxLength={255}
          required
        />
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
        <Label htmlFor="admin-email">Your email</Label>
        <Input
          id="admin-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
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
      </div>
      <Button type="submit" className="w-full" disabled={isSaving}>
        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Create organization
      </Button>
    </form>
  )
}
