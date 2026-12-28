import { HZ, TOP, FLOOR, type Frame, type Gate } from './physics'

const EDGE_TICKS = Math.round(0.85 * HZ)
// The first climb reaches the ceiling at 1.33 s. Let a two-second hold see
// the direction before the full edge pulse. One corrective input cancels it.
export function rescueCue(frames: readonly Frame[], tick: number, held: boolean) {
  const edge = held ? TOP : FLOOR
  const f = frames[tick]
  if (f.gates === 9 || f.y !== edge) return
  let age = 0
  while (age < EDGE_TICKS && frames[tick - age - 1]?.y === edge) age++
  if (age < (f.gates === 0 ? HZ / 2 : EDGE_TICKS)) return
  return { direction: held ? 'dive' : 'climb', pulse: age === EDGE_TICKS }
}

/** All timing comes from the flight tick. A pause or a replay seek cannot age a cue. */
export const GUIDE_TICKS = Math.round(1.5 * HZ)
export const BURST_TICKS = Math.round(0.78 * HZ)
export function openingHint(first: boolean, tick: number, gates: Gate[]) {
  if (!first) return
  const gate = tick < gates[0].tick ? 0 : 1
  const age = tick - (gate === 0 ? 0 : gates[0].tick)
  if (age < 0 || age >= GUIDE_TICKS) return
  const fade = Math.min(1, age / 12, (GUIDE_TICKS - age) / 55)
  return { gate, alpha: fade * fade * (3 - 2 * fade) }
}

export function windBloom(frames: readonly Frame[], tick: number) {
  if (!frames[tick].ready) return 0
  let since = tick
  while (since > 0 && tick - since < BURST_TICKS && frames[since - 1].ready) since--
  return (1 - (tick - since) / BURST_TICKS) ** 2
}

export function field(w: number, h: number) {
  const mobile = w / h < 0.86
  return {
    horizontal: w / (HZ * (mobile ? 6.08 : 5.98)),
    anchor: w * (mobile ? 0.245 : 0.238),
    vertical: h * (mobile ? 0.79 : 0.87)
  }
}
