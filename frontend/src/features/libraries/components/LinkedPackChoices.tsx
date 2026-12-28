import { CheckCircle2 } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import type { PackLink } from '@/features/libraries/types/packs'

const GROUPS = [
  { type: 'taxonomy', heading: 'Taxonomies' },
  { type: 'requirements', heading: 'Requirement sets' },
] as const

/** What a pack links to and nobody has to import: tick what should come along. */
export function LinkedPackChoices({
  links,
  ticked,
  onChange,
}: {
  links: PackLink[]
  ticked: string[]
  onChange: (ticked: string[]) => void
}) {
  if (links.length === 0) return null
  const toggle = (slug: string) =>
    onChange(ticked.includes(slug) ? ticked.filter((other) => other !== slug) : [...ticked, slug])

  return (
    <div className="space-y-3" data-testid="linked-packs">
      {GROUPS.map(({ type, heading }) => {
        const inGroup = links.filter((link) => link.packType === type)
        if (inGroup.length === 0) return null
        return (
          <fieldset key={type} className="space-y-1.5">
            <legend className="mb-1.5 text-sm font-medium">{heading}</legend>
            {inGroup.map((link) =>
              link.isImported ? (
                <p key={link.slug} className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
                  {link.name}
                  <span className="text-xs text-muted-foreground">already imported</span>
                </p>
              ) : (
                <label key={link.slug} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={ticked.includes(link.slug)}
                    onCheckedChange={() => toggle(link.slug)}
                  />
                  {link.name}
                </label>
              )
            )}
          </fieldset>
        )
      })}
      <p className="text-xs text-muted-foreground">
        You can add the others later. Their links switch on by themselves.
      </p>
    </div>
  )
}
