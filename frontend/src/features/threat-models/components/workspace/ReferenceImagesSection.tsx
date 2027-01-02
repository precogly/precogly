import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  useDeleteReferenceImage,
  useReferenceImages,
  useUploadReferenceImage,
} from '@/features/threat-models/api/reference-images'
import { ReferenceImageGallery } from './ReferenceImageGallery'
import { ReferenceImageUploader } from './ReferenceImageUploader'
import { ReferenceImageViewer } from './ReferenceImageViewer'

export function ReferenceImagesSection({ threatModelId, canEdit }: { threatModelId: string; canEdit: boolean }) {
  const { t } = useTranslation('threat-models')
  const { data: images = [] } = useReferenceImages(threatModelId)
  const upload = useUploadReferenceImage()
  const remove = useDeleteReferenceImage()
  const [viewing, setViewing] = useState<number | null>(null)

  return (
    <div className="space-y-4">
      {canEdit && (
        <ReferenceImageUploader
          isUploading={upload.isPending}
          onUpload={async (file, description) => {
            await upload.mutateAsync({ threatModelId, file, description })
          }}
        />
      )}
      {images.length === 0 && !canEdit ? (
        <p className="text-sm">{t('referenceImagesSection.noReferenceImages')}</p>
      ) : (
        images.length > 0 && (
          <ReferenceImageGallery
            images={images}
            onImageClick={setViewing}
            onDelete={
              canEdit
                ? async (imageId) => {
                    await remove.mutateAsync(imageId)
                  }
                : undefined
            }
          />
        )
      )}
      {viewing !== null && (
        <ReferenceImageViewer
          images={images}
          initialIndex={viewing}
          open
          onOpenChange={(open) => !open && setViewing(null)}
        />
      )}
    </div>
  )
}
