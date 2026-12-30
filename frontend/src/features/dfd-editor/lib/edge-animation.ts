/**
 * A canvas saved before the line carried security can carry `animated: true`
 * on its flows, from when animation was the default. React Flow turns that
 * flag into an `animated` class on the edge, and the class sets its own dash
 * pattern, which overrides the one the line style asks for: a saved encrypted
 * flow draws dashed and moving instead of solid. The line shows security now,
 * so the flag is dropped when a canvas loads.
 */
export function withoutEdgeAnimation<T extends { animated?: boolean }>(edges: T[]): T[] {
  return edges.map((edge) => (edge.animated ? { ...edge, animated: false } : edge))
}
