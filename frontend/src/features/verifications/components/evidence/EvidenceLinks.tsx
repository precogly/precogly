import { ExternalLink } from 'lucide-react'
import type { WebLink } from '@/features/portfolio/types/portfolio'

export function EvidenceLinks({ links }: { links: WebLink[] }) {
  if (links.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map((link, index) => (
        <li key={index}>
          {/^https?:\/\//i.test(link.url) ? (
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
            >
              {link.label || link.url}
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            <span>{link.label || link.url}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
