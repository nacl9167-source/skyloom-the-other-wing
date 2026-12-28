import { aperture, CORE, type Frame, type Gate } from './physics.ts'
export type Outcome = 'relay' | 'core' | 'pass' | 'miss'
// Use the last crossing, even during a replay seek. A solo pass is not a miss.
export function outcome(frames: Frame[], after: Frame, gates: Gate[]) {
  const i = after.gates - 1
  const before = frames[after.tick - 1]
  const offset = after.y - gates[i].y
  const kind: Outcome =
    after.hits === before.hits
      ? 'miss'
      : after.knots !== before.knots
        ? 'relay'
        : Math.abs(offset) <= CORE
          ? 'core'
          : 'pass'
  const previous = gates[i - 1]?.tick
  const recovered = kind !== 'miss' && i > 0 && frames[previous].hits === frames[previous - 1].hits
  const close = kind === 'miss' && Math.abs(offset) - aperture(i) <= 0.07
  return { kind, recovered, close, high: offset < 0 }
}
