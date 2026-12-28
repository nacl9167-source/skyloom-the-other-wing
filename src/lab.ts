// No saved games or precomputed counts. Both scoring rules see the very
// same old y samples. The two pilots choose their targets independently.
import * as old from './legacy.ts'
import { chain } from './control.ts'
import { capture, END, makePilot, noWind, replay, wake, SEED, type Wind } from './physics.ts'

export function inspectRelay(raw: Wind) {
  const direct = old.capture(old.makePilot(false), old.noWind)
  const before = old.replay(direct, raw)[END].knots
  const lane = wake(raw, SEED)
  const centered = capture(makePilot(false), noWind)
  const after = replay(centered, lane)[END].knots
  const chase = capture(makePilot(true), lane)
  const active = replay(chase, lane)[END].knots
  return { before, after, active }
}
export function diagnose() {
  const rows = chain().map(edges => {
    const incoming = old.trail({ seed: SEED, params: { ...old.STANDARD }, edges })
    return inspectRelay(incoming)
  })
  const before = rows.filter(r => r.before >= 8).length
  const after = rows.filter(r => r.after >= 8).length
  const advantage = rows.filter(r => r.active >= r.after + 3).length
  return { rows, before, after, advantage }
}
