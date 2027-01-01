/** A file from the API. A plain link would not send the Authorization header. */

import i18n from '@/i18n'
import { currentLanguage } from '@/i18n'
import { API_BASE, ApiError, getAccessToken, getCurrentUser } from '@/lib/api'

function fetchFile(path: string) {
  const token = getAccessToken()
  return fetch(`${API_BASE}${path}`, {
    headers: {
      'Accept-Language': currentLanguage(),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  })
}

export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  let response = await fetchFile(path)
  if (response.status === 401) {
    await getCurrentUser() // refreshes the session
    response = await fetchFile(path)
  }
  if (!response.ok) {
    const data = await response.json().catch(() => undefined)
    throw new ApiError(i18n.t('risks:download.downloadFailed'), response.status, data)
  }
  const url = URL.createObjectURL(await response.blob())
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download =
    response.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] ?? fallbackName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
