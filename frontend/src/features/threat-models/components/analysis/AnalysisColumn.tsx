import type { ReactNode } from 'react'

export function AnalysisColumn({
  title,
  note,
  action,
  children,
}: {
  title: string
  note?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={title} className="flex h-full min-w-0 flex-col">
      <header className="border-b px-3 py-2">
        <div className="flex min-h-8 items-center justify-between gap-2">
          <h2 className="font-medium">{title}</h2>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </div>
        {note && <div className="text-xs text-muted-foreground">{note}</div>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">{children}</div>
    </section>
  )
}
