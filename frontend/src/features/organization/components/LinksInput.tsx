import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { WebLink } from '@/features/portfolio/types/portfolio'

export function LinksInput({
  links,
  onChange,
}: {
  links: WebLink[]
  onChange: (links: WebLink[]) => void
}) {
  const change = (index: number, changes: Partial<WebLink>) =>
    onChange(links.map((link, position) => (position === index ? { ...link, ...changes } : link)))

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium mb-2">Links</legend>
      {links.map((link, index) => (
        <div key={index} className="flex gap-2">
          <Input
            aria-label={`Link ${index + 1} label`}
            placeholder="Label"
            className="w-40"
            value={link.label ?? ''}
            onChange={(event) => change(index, { label: event.target.value })}
          />
          <Input
            type="url"
            aria-label={`Link ${index + 1} address`}
            placeholder="https://"
            value={link.url}
            onChange={(event) => change(index, { url: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove link ${index + 1}`}
            onClick={() => onChange(links.filter((_, position) => position !== index))}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...links, { label: '', url: '' }])}
      >
        <Plus className="mr-1 h-4 w-4" />
        Link
      </Button>
    </fieldset>
  )
}
