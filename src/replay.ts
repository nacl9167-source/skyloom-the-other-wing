// The archive predates explicit versions. Missing version means the original
// flight model, even when a current pilot inherits an old trail.
import { WING_VERSION } from './stitch.ts'
import * as original from './legacy.ts'
import {
  course,
  END,
  initial,
  noWind,
  replay,
  SCHEMA,
  trail,
  wake,
  type Frame,
  type Params,
  type Session,
  type Tape,
  type Wind
} from './physics.ts'

export function validTape(t: Tape): boolean {
  if (!t || !t.params) return false
  return (
    (t.version === undefined || t.version === 1 || t.version === SCHEMA) &&
    Number.isSafeInteger(t.seed) &&
    [t.params.gravity, t.params.lift, t.params.flow].every(n => Number.isFinite(n) && n >= 0 && n <= 4) &&
    Array.isArray(t.edges) &&
    t.edges.length <= END &&
    t.edges.every((n, i) => Number.isInteger(n) && n >= 0 && n < END && (!i || t.edges[i - 1] < n))
  )
}
export function validRecording(t: Tape) {
  return t?.version === WING_VERSION ? validTape({ ...t, version: SCHEMA }) : validTape(t)
}
export function legacy(input: Tape) {
  if (!validTape(input)) throw Error('Incompatible recording')
  return input.version !== SCHEMA
}
export function rawPath(input: Tape) {
  return legacy(input) ? original.trail(input) : trail(input)
}
export function replayFrames(input: Tape, wind: Wind = noWind, params: Params = input.params): Frame[] {
  if (!legacy(input)) return replay(input, wind, params)
  return original
    .replay(input, wind, params)
    .map(f => ({ ...initial(), ...f, inZone: true, reserve: f.charge, ready: f.charge >= original.READY }))
}
export function playback(s: Session, completed = true) {
  const old = legacy(s.input),
    ghost = rawPath(s.prior)
  const wind = old ? ghost : wake(ghost, s.input.seed)
  const gates = (old ? original.course : course)(s.input.seed)
  return {
    gates,
    wind,
    ghost,
    legacy: old,
    partner: s.partner ?? 0,
    priorKnots: s.priorKnots ?? 0,
    frames: completed ? replayFrames(s.input, wind) : [initial()]
  }
}
export function knotFlags(frames: Frame[], gates = course()) {
  return gates.reduce(
    (mask, g, i) => mask | (frames[g.tick].knots > frames[g.tick - 1].knots ? 1 << i : 0),
    0
  )
}
