import { useTranslation } from 'react-i18next'
import { currentLanguage } from '@/i18n'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, getAccessToken } from '@/lib/api'
import type { ReferenceImage } from '@/features/threat-models/types/core'

export function useReferenceImages(threatModelId: string | null) {
  return useQuery({
    queryKey: ['reference-images', threatModelId],
    queryFn: async () => {
      const response = await api.get<{ results: ReferenceImage[] }>(
        `/threat-models/${threatModelId}/reference-images/`
      )
      return response.results
    },
    enabled: !!threatModelId,
  })
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** The picture itself, as a data URL: an img tag can't send the sign-in. */
export function useReferenceImageSource(image: ReferenceImage) {
  const { t } = useTranslation('threat-models')
  return useQuery({
    queryKey: ['reference-image-file', image.id],
    queryFn: async () => {
      const token = getAccessToken()
      const response = await fetch(image.imageUrl, {
        headers: {
          'Accept-Language': currentLanguage(),
          ...(token && { Authorization: `Bearer ${token}` }),
        },
      })
      if (!response.ok) throw new Error(t('useReferenceImageSource.couldNotLoadThePicture', { status: response.status }))
      return readAsDataUrl(await response.blob())
    },
  })
}

export function useUploadReferenceImage() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      threatModelId,
      file,
      description,
    }: {
      threatModelId: string
      file: File
      description?: string
    }) => {
      return api.uploadFile<ReferenceImage>(
        `/threat-models/${threatModelId}/reference-images/upload/`,
        file,
        description ? { description } : undefined
      )
    },
    onSuccess: (_, { threatModelId }) => {
      queryClient.invalidateQueries({
        queryKey: ['reference-images', threatModelId],
      })
      queryClient.invalidateQueries({
        queryKey: ['threat-models'],
      })
    },
  })
}

export function useDeleteReferenceImage() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (imageId: number) => {
      return api.delete(`/reference-images/${imageId}/`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reference-images'] })
    },
  })
}

export function useUpdateReferenceImage() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      imageId,
      data,
    }: {
      imageId: number
      data: { description?: string; displayOrder?: number }
    }) => {
      return api.patch<ReferenceImage>(`/reference-images/${imageId}/`, data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reference-images'] })
    },
  })
}
