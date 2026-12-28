import { BLUE, predicted, type Pattern, type WingFrame } from './stitch.ts'
import { HZ } from './physics.ts'

// Entering the return gate alone does not mean the arc encloses the blue star.
// Show one decision across the ring, the meter and the two-note signal.
// If blue has already passed or the gate is closing, allow a solo landing.
export function releaseCue(g: Pattern | undefined, f: WingFrame) {
  if (!g || f.tick <= g.start || !f.ready) return false
  return (
    !!(f.caught & BLUE) ||
    predicted(f, g.link) ||
    f.tick >= g.link.tick ||
    g.end - f.land <= Math.round(0.15 * HZ)
  )
}
