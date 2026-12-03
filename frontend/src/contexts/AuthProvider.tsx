import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  getCurrentUser,
  isAuthenticated,
  clearTokens,
  onSessionExpired,
  type LoginCredentials,
  type RegisterInput,
} from '@/lib/api'
import { AuthContext, type AuthContextType, type User } from './AuthContext'

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  // True after the user signs out from the menu, so RootRoute sends them to a plain
  // /login rather than to /login?redirect=<the page they left>.
  const [signedOutByUser, setSignedOutByUser] = useState(false)
  const userRef = useRef<User | null>(null)
  useEffect(() => {
    userRef.current = user
  }, [user])

  // Check for existing auth on mount
  useEffect(() => {
    async function checkAuth() {
      if (isAuthenticated()) {
        try {
          const currentUser = await getCurrentUser()
          setUser(currentUser)
        } catch {
          // Token expired or invalid
          clearTokens()
        }
      }
      setIsLoading(false)
    }
    checkAuth()
  }, [])

  // apiFetch has already cleared the tokens when this fires: a request got 401 and
  // refreshing did not help. Signing out here makes RootRoute send the user to
  // /login?redirect=<current page>, and Login brings them back after.
  useEffect(() => {
    return onSessionExpired(() => {
      // Only a signed-in UI has anything to undo. A public page, or the check on
      // mount, can get 401 with nobody signed in, and clearing the cache then
      // would refetch and 401 again.
      if (!userRef.current) return
      // Unlike logout(), keep the selected organization and team: the same user
      // usually signs back in, and WorkspaceProvider ignores a saved selection
      // that is not one of the signed-in user's. The cache goes, so another
      // user signing in on this browser never sees the previous user's data.
      queryClient.clear()
      setUser(null)
    })
  }, [queryClient])

  const login = useCallback(async (credentials: LoginCredentials) => {
    const response = await apiLogin(credentials)
    setSignedOutByUser(false)
    setUser(response.user)
  }, [])

  const register = useCallback(async (input: RegisterInput) => {
    const response = await apiRegister(input)
    setSignedOutByUser(false)
    setUser(response.user)
  }, [])

  const logout = useCallback(async () => {
    try {
      await apiLogout()
    } catch {
      // Ignore logout API errors - we still want to clear local state
    }
    queryClient.clear()
    localStorage.removeItem('precogly_current_org')
    localStorage.removeItem('precogly_current_team')
    setSignedOutByUser(true)
    setUser(null)
  }, [queryClient])

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    signedOutByUser,
    login,
    register,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
