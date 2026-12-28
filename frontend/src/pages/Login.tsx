import { useState } from 'react'
import { useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { safeRedirect } from '@/features/organization/lib/redirect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Shield, Loader2, Eye, EyeOff } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'

const WRONG_SIGN_IN =
  "That email and password don't match. If you were invited, open your invitation link first."

export function Login() {
  const [searchParams] = useSearchParams()
  // An invitation link sends its address along
  const [email, setEmail] = useState(searchParams.get('email') ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  // Check for redirect in query params first (from magic link), then location state
  const redirectParam = searchParams.get('redirect')
  const from = safeRedirect(redirectParam || (location.state as { from?: string })?.from)

  // Signing in on the way to the consent page is the first step of granting an MCP
  // client access; without saying so, a signed-out user cannot tell why they are here.
  const connectingClient = redirectParam?.startsWith('/oauth/consent') ?? false

  // Only an invitation makes an account
  const signupUrl = redirectParam?.startsWith('/invite/') ? `/signup?${searchParams}` : null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setIsLoading(true)

    try {
      await login({ email, password })
      navigate(from, { replace: true })
    } catch (err) {
      // The same words for every refusal, so they never tell who has an account.
      const isRefused = err instanceof ApiError && err.status === 400
      setError(isRefused ? WRONG_SIGN_IN : errorMessage(err))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="flex items-center gap-2 text-primary">
              <Shield className="h-8 w-8" />
              <span className="text-2xl font-bold">Precogly</span>
            </div>
          </div>
          <CardTitle>Welcome back</CardTitle>
          <CardDescription>
            {connectingClient
              ? 'Sign in to connect an MCP client to your account'
              : 'Sign in to your account to continue'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <div className="flex justify-end items-center mt-2">
                <Link
                  to="/forgot-password"
                  className="text-xs text-muted-foreground hover:text-primary"
                >
                  Forgot password?
                </Link>
              </div>
            </div>

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sign in
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            {signupUrl ? (
              <>
                Don't have an account?{' '}
                <Link to={signupUrl} className="text-primary hover:underline">
                  Create one
                </Link>
              </>
            ) : (
              'No account yet? Ask an Admin to invite you.'
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
