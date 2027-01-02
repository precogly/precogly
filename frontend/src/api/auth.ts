/**
 * Auth API hooks for password reset, change, and other auth operations.
 */

import { useTranslation } from 'react-i18next'
import { currentLanguage } from '@/i18n'
import { useMutation } from '@tanstack/react-query'
import { apiFetch, ApiError, API_BASE, login } from '@/lib/api'

interface ChangePasswordInput {
  email: string
  oldPassword: string
  newPassword1: string
  newPassword2: string
}

/**
 * Change the current user's password. That ends every sign-in, this one too, so
 * sign in again with the new one.
 */
export function useChangePassword() {
  return useMutation({
    mutationFn: async ({ email, oldPassword, newPassword1, newPassword2 }: ChangePasswordInput) => {
      await apiFetch('/auth/password/change/', {
        method: 'POST',
        body: JSON.stringify({
          old_password: oldPassword,
          new_password1: newPassword1,
          new_password2: newPassword2,
        }),
      })
      await login({ email, password: newPassword1 })
    },
  })
}

/**
 * Request a password reset email.
 */
export function useRequestPasswordReset() {
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async (email: string) => {
      const response = await fetch(`${API_BASE}/auth/password/reset/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept-Language': currentLanguage() },
        body: JSON.stringify({ email }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new ApiError(t('useRequestPasswordReset.failedToSendResetEmail'), response.status, error)
      }

      return response.json()
    },
  })
}

interface ConfirmPasswordResetInput {
  uid: string
  token: string
  newPassword1: string
  newPassword2: string
}

/**
 * Confirm password reset with the token from email.
 */
export function useConfirmPasswordReset() {
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async ({ uid, token, newPassword1, newPassword2 }: ConfirmPasswordResetInput) => {
      const response = await fetch(`${API_BASE}/auth/password/reset/confirm/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept-Language': currentLanguage() },
        body: JSON.stringify({
          uid,
          token,
          new_password1: newPassword1,
          new_password2: newPassword2,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new ApiError(t('useConfirmPasswordReset.failedToResetPassword'), response.status, error)
      }

      return response.json()
    },
  })
}
