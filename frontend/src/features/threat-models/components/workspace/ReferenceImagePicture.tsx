import { ImageOff, Loader2 } from 'lucide-react'
import { useReferenceImageSource } from '@/features/threat-models/api/reference-images'
import type { ReferenceImage } from '@/features/threat-models/types/core'

export function ReferenceImagePicture({
  image,
  className,
}: {
  image: ReferenceImage
  className?: string
}) {
  const { data: source, isError } = useReferenceImageSource(image)

  if (source) return <img src={source} alt={image.filename} className={className} />
  return isError ? (
    <ImageOff aria-label={image.filename} className="m-auto h-6 w-6 text-muted-foreground" />
  ) : (
    <Loader2 className="m-auto h-6 w-6 animate-spin text-muted-foreground" />
  )
}
