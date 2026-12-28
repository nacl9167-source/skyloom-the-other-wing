// World y runs downwards. The horizontal axis is simulation time, never wall time.
export const HZ = 120
export const DURATION = 36
export const END = HZ * DURATION
export const SEED = 909
export const TOP = 0.115,
  FLOOR = 0.875
export const GAP = 0.117,
  RADIUS = 0.058,
  READY = 0.72
export type Params = { gravity: number; lift: number; flow: number }
export const STANDARD: Readonly<Params> = { gravity: 0.78, lift: 0.86, flow: 1 }
export type Gate = { tick: number; y: number }
export type Tape = { seed: number; params: Params; edges: number[] }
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
}
export type Wind = Float64Array
export type Pilot = (f: Readonly<Frame>, gate: Gate, wind: Wind) => boolean

export function course(seed = SEED): Gate[] {
  let s = seed >>> 0
  return [0.395, 0.59, 0.345, 0.48, 0.65, 0.435, 0.31, 0.585, 0.415].map((y, i) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return { tick: 420 + i * 468, y: y + (s / 4294967296 - 0.5) * 0.04 }
  })
}

export function initial(): Frame {
  return { tick: 0, y: 0.52, v: 0, near: false, charge: 0, gates: 0, solo: 0, relay: 0, knots: 0, hits: 0 }
}

export function step(f: Frame, down: boolean, gates: Gate[], wind: Wind, p: Params) {
  if (f.tick >= END) return
  f.tick++
  f.v += ((down ? -p.lift : p.gravity) - 1.82 * f.v) / HZ
  f.y += f.v / HZ
  if (f.y < TOP || f.y > FLOOR) {
    f.y = Math.min(FLOOR, Math.max(TOP, f.y))
    f.v = 0
  }
  // A trail stores energy only. It can never push a pilot away from a solo line.
  f.near = Math.abs(f.y - wind[f.tick]) <= RADIUS
  f.charge = Math.max(0, Math.min(1, f.charge + (f.near ? 1.12 * p.flow : -0.09) / HZ))
  const gate = gates[f.gates]
  if (gate && f.tick === gate.tick) {
    const distance = Math.abs(gate.y - f.y)
    if (distance <= GAP) {
      f.hits++
      f.solo += Math.round(1000 - (650 * distance) / GAP)
      if (f.charge >= READY) {
        f.knots++
        f.relay += 600
      }
    }
    f.gates++
    f.charge = 0
  }
}

export function capture(pilot: Pilot, wind: Wind, seed = SEED, params = STANDARD) {
  const f = initial(),
    gates = course(seed),
    edges: number[] = []
  let held = false
  while (f.tick < END) {
    const down = pilot(f, gates[Math.min(f.gates, gates.length - 1)], wind)
    if (held !== down) edges.push(f.tick)
    held = down
    step(f, held, gates, wind, params)
  }
  return { seed, params: { ...params }, edges }
}

export function replay(tape: Tape, wind: Wind, params = tape.params) {
  const gates = course(tape.seed),
    f = initial(),
    frames = [{ ...f }]
  let i = 0
  while (f.tick < END) {
    if (tape.edges[i] === f.tick) i++
    step(f, i % 2 === 1, gates, wind, params)
    frames.push({ ...f })
  }
  return frames
}

export const noWind = new Float64Array(END + 1).fill(-1)
export function trail(prior: Tape) {
  return Float64Array.from(replay(prior, noWind), f => f.y)
}
export function demoPilot(seed = SEED) {
  const gates = course(seed)
  let held = false
  return capture(
    (f, g) => {
      if (f.tick % 22 === 0) {
        const i = Math.min(f.gates, 8)
        const side = i % 2 === 0 ? -1 : 1
        const offset = side * (0.058 + 0.15 * Math.min(1, Math.max(0, (g.tick - f.tick - 40) / 195)))
        const target = gates[i].y + offset
        held = f.y + 0.43 * f.v > target
      }
      return held
    },
    noWind,
    seed
  )
}

// The attract pilot only changes its mind every 150 ms. It obeys the same controls.
export function makePilot(chase: boolean): Pilot {
  let held = false
  return (f, gate, wind) => {
    if (f.tick % 18 === 0) {
      const seek = chase && gate.tick - f.tick > 218 && f.charge < 0.96
      const target = seek ? wind[Math.min(END, f.tick + 28)] : gate.y
      held = f.y + 0.42 * f.v > target
    }
    return held
  }
}
