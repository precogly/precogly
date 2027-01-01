import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Opens the details of what a card or row stands for: the same everywhere. */
export function DetailsButton(props: ComponentProps<typeof Button>) {
  const { t } = useTranslation()
  return (
    <Button
      variant="ghost"
      size="sm"
      {...props}
      className={cn('h-6 px-2 text-xs hover:bg-foreground/10', props.className)}
    >
      {t('details')}
    </Button>
  )
}

/** An action of a card, as an icon. The label is its name and its hint. */
export function CardIconButton({
  label,
  className,
  ...props
}: ComponentProps<typeof Button> & { label: string }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      {...props}
      className={cn(
        'h-6 w-6 text-muted-foreground hover:bg-foreground/10 [&_svg]:size-3.5',
        className
      )}
    />
  )
}
