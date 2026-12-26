import { STRATEGY_LABELS, type Risk } from '../types/risk'

/** "Reduce · C10, C6" */
export function ResponseSummary({ responses }: { responses: Risk['responses'] }) {
  if (responses.length === 0) return <span className="text-muted-foreground">None yet</span>
  return (
    <>
      {responses.map((response) => (
        <span key={response.id} className="block">
          {STRATEGY_LABELS[response.strategy]}
          {response.controls.length > 0 &&
            ` · ${response.controls.map((control) => control.displayNumber).join(', ')}`}
        </span>
      ))}
    </>
  )
}
