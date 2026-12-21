import { useMemo } from 'react'

interface SvgIconProps {
  svg: string
  className?: string
  alt?: string
}

export function SvgIcon({ svg, className, alt = '' }: SvgIconProps) {
  const dataUri = useMemo(
    // encodeURIComponent, not btoa: btoa throws on any non-Latin-1 character.
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    [svg]
  )

  return <img src={dataUri} className={className} alt={alt} />
}
