// Positive y points down. Each edge toggles the only button before that tick.
export const HZ = 120,
  DURATION = 36,
  END = HZ * DURATION,
  SEED = 909
export const TOP = 0.115,
  FLOOR = 0.875,
  GAP = 0.117,
  RADIUS = 0.064,
  READY = 0.72,
  CORE = 0.032
export const SCHEMA = 2
export type Params = { gravity: number; lift: number; flow: number }
export const STANDARD: Readonly<Params> = { gravity: 0.96, lift: 1.02, flow: 1 }
export type Gate = { tick: number; y: number }
export type Tape = { seed: number; params: Params; edges: number[]; version?: number }
export type Frame = {
  tick: number
  y: number
  v: number
  near: boolean
  charge: number
  gates: number
  solo: number
  relay: number
  knots: number
  hits: number
  streak: number
  best: number
  ready: boolean
  reserve: number
  inZone: boolean
}
export type Session = { input: Tape; prior: Tape; demo: boolean; partner?: number; priorKnots?: number }
export type Wind = Float64Array
export type Pilot = (f: Readonly<Frame>, gate: Gate, wind: Wind) => boolean
export type Tuning = {
  rate: number
  loss: number
  turn: number
  width: number
  offset: number
  open: number
  cut: number
}
export const RULES: Tuning = {
  rate: 1.04,
  loss: 0.216,
  turn: 8.8,
  width: RADIUS,
  offset: 0.144,
  open: 323,
  cut: 81
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const times = [420, 966, 1500, 1998, 2466, 2922, 3354, 3768, 4152]
export function course(seed = SEED): Gate[] {
  let s = seed >>> 0
  return [0.435, 0.565, 0.4, 0.625, 0.347, 0.52, 0.3, 0.65, 0.4].map((y, i) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return { tick: times[i], y: y + (s / 4294967296 - 0.5) * 0.04 }
  })
}
export function initial(): Frame {
  return {
    tick: 0,
    y: 0.52,
    v: 0,
    near: false,
    charge: 0,
    gates: 0,
    solo: 0,
    relay: 0,
    knots: 0,
    hits: 0,
    streak: 0,
    best: 0,
    ready: false,
    reserve: 0,
    inZone: false
  }
}
export const noWind = new Float64Array(END + 1).fill(-1)
export const stage = (index: number) => Math.min(2, Math.floor(index / 3))
export const aperture = (i: number) => GAP - stage(i) * 0.013
export const multiplier = (streak: number) => Math.min(4, Math.max(1, Math.ceil(streak / 2)))
export function knotValue(gate: number, streak: number) {
  return (gate === 8 ? 600 : 300) * multiplier(streak)
}
// The ghost follows the exact tape. Its wing sheds a wake on the side of its
// approach. A centered tape must still give the next pilot a place to bank.
export function wake(path: Wind, seed = SEED, t = RULES) {
  if (path === noWind) return noWind
  const out = path.slice(),
    gates = course(seed)
  for (const [i, g] of gates.entries()) {
    const start = g.tick - t.open,
      stop = g.tick - t.cut
    let mean = 0
    for (let j = start; j <= stop; j++) mean += path[j] - g.y
    mean /= stop - start + 1
    const side = Math.abs(mean) > 0.022 ? Math.sign(mean) : i % 2 ? 1 : -1
    const offset = t.offset + stage(i) * 0.009
    const min = g.y + side * offset
    for (let j = start - 85; j <= stop + 74; j++) {
      const w = clamp(Math.min((j - start + 85) / 85, (stop + 74 - j) / 74), 0, 1)
      const center = min + side * clamp((path[j] - g.y) * side - 0.09, -0.025, 0.085) * 0.65
      out[j] = path[j] + (clamp(center, TOP + 0.036, FLOOR - 0.036) - path[j]) * (w * w * (3 - 2 * w))
    }
  }
  return out
}
export function step(f: Frame, down: boolean, gates: Gate[], wind: Wind, p: Params, t = RULES) {
  if (f.tick >= END) return
  f.tick++
  const drag = (down ? f.v > 0 : f.v < 0) ? t.turn : 2.35
  f.v += ((down ? -p.lift : p.gravity) - drag * f.v) / HZ
  f.y += f.v / HZ
  if (f.y < TOP || f.y > FLOOR) {
    f.y = clamp(f.y, TOP, FLOOR)
    f.v = 0
  }
  const gate = gates[f.gates],
    left = gate ? gate.tick - f.tick : -1
  f.inZone = left <= t.open && left >= t.cut
  f.near = f.inZone && Math.abs(f.y - wind[f.tick]) <= t.width
  f.charge = clamp(f.charge + (f.near ? t.rate * p.flow : -t.loss) / HZ, 0, 1)
  // Worst-case charge at the gate, including every tick the pilot can spend away.
  f.reserve = left >= 0 ? Math.max(0, f.charge - (left * t.loss) / HZ - 1e-12) : 0
  f.ready = left > 0 && f.reserve >= READY
  if (gate && left === 0) {
    const distance = Math.abs(gate.y - f.y)
    if (distance <= aperture(f.gates)) {
      f.hits++
      f.solo += Math.round(1000 - (650 * distance) / aperture(f.gates))
      if (f.charge >= READY) {
        f.knots++
        f.streak++
        f.best = Math.max(f.best, f.streak)
        f.relay += knotValue(f.gates, f.streak)
      } else f.streak = 0
    } else f.streak = 0
    f.gates++
    f.charge = 0
    f.reserve = 0
  }
}
export function capture(pilot: Pilot, wind: Wind, seed = SEED, params = STANDARD, t = RULES): Tape {
  const f = initial(),
    gates = course(seed),
    edges: number[] = []
  let held = false
  while (f.tick < END) {
    const down = pilot(f, gates[Math.min(f.gates, 8)], wind)
    if (held !== down) edges.push(f.tick)
    held = down
    step(f, held, gates, wind, params, t)
  }
  return { seed, params: { ...params }, edges, version: SCHEMA }
}
export function replay(tape: Tape, wind: Wind, params = tape.params, t = RULES) {
  const gates = course(tape.seed),
    f = initial(),
    frames = [{ ...f }]
  let i = 0
  while (f.tick < END) {
    if (tape.edges[i] === f.tick) i++
    step(f, i % 2 === 1, gates, wind, params, t)
    frames.push({ ...f })
  }
  return frames
}
export function trail(prior: Tape, t = RULES) {
  return Float64Array.from(replay(prior, noWind, prior.params, t), f => f.y)
}
export function demoPilot(seed = SEED) {
  const gates = course(seed)
  let held = false
  return capture(
    (f, g) => {
      if (f.tick % 20 === 0) {
        const i = Math.min(f.gates, 8),
          side = i % 2 === 0 ? -1 : 1
        const offset = side * (0.012 + 0.185 * clamp((g.tick - f.tick - 53) / 94, 0, 1))
        held = f.y + 0.25 * f.v > gates[i].y + offset
      }
      return held
    },
    noWind,
    seed
  )
}
export function makePilot(chase: boolean, t = RULES): Pilot {
  let held = false
  return (f, gate, wind) => {
    if (f.tick % 18 === 0) {
      const left = gate.tick - f.tick
      const seek = chase && left > t.cut && !f.ready
      const aim = seek ? wind[clamp(f.tick + 20, gate.tick - t.open, gate.tick - t.cut)] : gate.y
      held = f.y + (chase ? 0.168 : 0.228) * f.v > aim
    }
    return held
  }
}
