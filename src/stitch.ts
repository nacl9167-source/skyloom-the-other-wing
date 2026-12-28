import {
  END,
  HZ,
  SEED,
  STANDARD,
  initial,
  multiplier,
  type Frame,
  type Params,
  type Session,
  type Tape
} from './physics.ts'

// Distance along the crease is time. Each star therefore has one exact cross-section
// of the player's polygon. No radius tests, frame interpolation or pre-awarded points.
export const WING_VERSION = 4
export const HITSTOP = Math.round(0.05 * HZ)
export const UNION = 220
export const PERFECT_BONUS = 260
const PERFECT_ERROR = 0.046
// These are final points. Saving a streak protects the NEXT real union,
// never multiplies a rescue. Even nine rescues pay less than one union.
export const RESCUE_PAY = [80, 50, 32, 20, 12, 8, 4, 3, 1] as const
export const MAX_DUO = 36 * (UNION + PERFECT_BONUS)
export type Jewel = { tick: number; x: number; value: number }
export type Pattern = {
  i: number
  start: number
  open: number
  end: number
  pull: number
  spring: number
  gold: Jewel[]
  link: Jewel
  broken: boolean
  tip: number
}
export type WingFrame = Frame & {
  origin: number
  release: number
  reach: number
  tangent: number
  land: number
  caught: number
  rescued: number
  joined: number
  early: number
  snap: number
  saves: number
  perfect: number
  clutch: number
}
export type Stitch = {
  i: number
  start: number
  tick: number
  closed: boolean
  solo: number
  relay: number
  rescue: boolean
  harmony: number
  perfect: boolean
  clutch: boolean
  miss?: 'early' | 'late' | 'idle' | 'empty' | 'blue'
  caught: number
  peak: number
}
export type Loom = {
  patterns: Pattern[]
  frames: WingFrame[]
  stitches: Stitch[]
  ghost: Float64Array
  prior: Stitch[]
  params: Params
}
export const tape = (edges: number[] = []): Tape => ({
  version: WING_VERSION,
  seed: SEED,
  params: { ...STANDARD },
  edges
})
// A sustained metronome is a practice run. Both downbeats AND releases
// must follow the same clock for most of the course. Leave short bursts
// and deliberately timed holds alone, including an identical pair of tapes.
export function fixedCadence({ edges, version }: Tape) {
  if (version !== WING_VERSION || edges.length < 8) return false
  const cycles = Math.floor((edges.length - 1) / 2)
  const span = edges[cycles * 2] - edges[0]
  if (span < END * 0.6) return false
  const period = span / cycles
  return edges.every((t, i) => Math.abs(t - edges[i % 2] - Math.floor(i / 2) * period) <= 4)
}
export const fraction = (g: Pattern, tick: number) => (tick - g.start) / (g.end - g.start)
export const at = (g: Pattern, u: number) => g.start + Math.round(u * (g.end - g.start))
export const double = (i: number) => (i >= 6 ? 2 : 1)
export const BLUE = 1 << 8
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

// Start, duration, gate width in ticks, then outward acceleration and return cost.
// The next stroke overlaps the departing butterfly. The 41–51-tick pickup
// after each gate belongs to the same 36-second clock, including hitstop.
const beats = [
  [0, 385, 132, 0.8, 1.23],
  [435, 480, 120, 0.71, 1.35],
  [962, 375, 96, 0.95, 1.3],
  [1388, 548, 111, 0.62, 1.45],
  [1985, 407, 89, 0.95, 1.12],
  [2438, 513, 102, 0.63, 1.55],
  [2999, 318, 78, 1.19, 1.01],
  [3359, 299, 75, 1.38, 1.17],
  [3699, 345, 81, 1.1, 1]
]
// One cross-section per beat for BOTH kinds of blue star. A rescue is
// strictly outside every normal target, inside a legal wide arc, and
// vertically separated from the gold even on a 390px phone.
const links = [
  [0.56, 0.71],
  [0.663, 0.7],
  [0.622, 0.73],
  [0.68, 0.79],
  [0.64, 0.81],
  [0.755, 0.59],
  [0.59, 0.79],
  [0.565, 0.76],
  [0.69, 0.71]
]
const clusters = [
  [
    [0.26, 0.24],
    [0.42, 0.38],
    [0.72, 0.51]
  ],
  [
    [0.32, 0.3],
    [0.49, 0.32],
    [0.78, 0.44]
  ],
  [
    [0.22, 0.26],
    [0.45, 0.56],
    [0.52, 0.36],
    [0.73, 0.61]
  ],
  [
    [0.28, 0.21],
    [0.49, 0.51],
    [0.59, 0.38],
    [0.767, 0.67]
  ],
  [
    [0.25, 0.29],
    [0.53, 0.4],
    [0.42, 0.69],
    [0.72, 0.66]
  ],
  [
    [0.2, 0.19],
    [0.35, 0.54],
    [0.68, 0.37],
    [0.6, 0.8]
  ],
  [
    [0.22, 0.2],
    [0.36, 0.49],
    [0.5, 0.38],
    [0.68, 0.68],
    [0.78, 0.43]
  ],
  [
    [0.2, 0.26],
    [0.33, 0.54],
    [0.64, 0.33],
    [0.49, 0.81],
    [0.71, 0.48]
  ],
  [
    [0.22, 0.25],
    [0.39, 0.56],
    [0.61, 0.36],
    [0.77, 0.55],
    [0.57, 0.84]
  ]
]
function patterns(): Pattern[] {
  return beats.map(([start, duration, width, pull, spring], i) => {
    const end = start + duration
    return {
      i,
      start,
      open: end - width,
      end,
      pull,
      spring,
      gold: clusters[i].map(([u, x], j) => ({
        tick: start + Math.round(u * duration),
        x,
        value: [80, 130, 180, 280, 230][j]
      })),
      link: { tick: -1, x: 0, value: 0 },
      broken: false,
      tip: start
    }
  })
}
function blankLoom(params: Params): Loom {
  return {
    patterns: patterns(),
    params,
    ghost: new Float64Array(END + 1),
    prior: [],
    stitches: [],
    frames: [
      {
        ...initial(),
        y: 0,
        origin: -1,
        release: -1,
        reach: 0,
        tangent: 0,
        land: 0,
        caught: 0,
        rescued: 0,
        joined: 0,
        saves: 0,
        perfect: 0,
        clutch: 0,
        snap: -1,
        early: -1
      }
    ]
  }
}

function returnTicks(g: Pattern, span: number, p: Params) {
  return Math.round(HZ * (0.17 + (g.spring * span * STANDARD.gravity) / Math.max(0.15, p.gravity)))
}
// The dashed prediction and the actual spring sample the same quarter-oscillation.
export function rebound(reach: number, u: number, tangent: number) {
  const t = clamp(u, 0, 1)
  // Retain the incoming tangent briefly so that releasing bends the arc
  // without a discontinuity in the plane's direction.
  return t === 1
    ? 0
    : Math.min(
        1,
        reach * Math.cos(Math.PI * 0.5 * t) * (1 - 0.14 * t * t) + tangent * t * (1 - t) * Math.exp(-14 * t)
      )
}
export function forecast(f: WingFrame, tick: number) {
  const start = f.release < 0 ? f.tick : f.release
  return rebound(f.release < 0 ? f.y : f.reach, (tick - start) / Math.max(1, f.land - start), f.tangent)
}
export const predicted = (f: WingFrame, s: Jewel) =>
  s.tick > f.tick && s.tick < f.land && s.x <= forecast(f, s.tick)
export function advance(l: Loom, down: boolean) {
  const prev = l.frames[l.frames.length - 1]
  if (prev.tick >= END) return prev
  const f = { ...prev, tick: prev.tick + 1 }
  l.frames.push(f)
  const g = l.patterns[f.gates]
  if (!g || prev.tick < g.start) {
    f.v = 0
    if (g && f.tick === g.start) f.y = 0
    return f
  }
  const p = l.params
  if (prev.tick === g.start) {
    f.origin = f.release = f.early = f.snap = -1
    f.y = f.v = f.caught = f.charge = f.reach = 0
    f.ready = f.near = f.inZone = false
  }
  const before = f.y
  if (down) {
    if (f.origin < 0) f.origin = prev.tick
    f.release = -1
    const target = ((1 - f.y) * g.pull * p.lift) / STANDARD.lift
    f.v += (target - f.v) * (1 - Math.exp((-(0.5 + p.flow * 0.5) * 23) / HZ))
    f.y = clamp(f.y + Math.max(0.055, f.v) / HZ, 0, 1)
    f.land = f.tick + returnTicks(g, f.y, p)
    f.tangent = (f.y - before) * (f.land - f.tick)
  } else if (f.origin >= 0) {
    if (f.release < 0) {
      f.release = prev.tick
      f.reach = f.y
    }
    f.y = forecast(f, f.tick)
  } else f.land = f.tick
  f.v = (f.y - before) * HZ
  if (f.land > g.end && f.snap < 0) f.snap = f.tick
  if (f.snap < 0) {
    for (let j = 0; j < g.gold.length; j++) {
      const s = g.gold[j]
      if (s.tick === f.tick && f.y >= s.x) f.caught |= 1 << j
    }
    if (g.link.tick === f.tick && f.y >= g.link.x) f.caught |= BLUE
  }
  f.charge = f.y
  f.reserve = fraction(g, f.land)
  f.near = !!(f.caught & BLUE)
  f.inZone = f.land >= g.open && f.land <= g.end
  f.ready = down && f.inZone
  const landed = f.release >= 0 && f.tick === f.land
  if (landed && f.tick < g.open) {
    // A closed loop above the gate cannot donate stars to another loop.
    f.caught = 0
    f.origin = f.release = -1
    f.early = f.tick
    f.near = false
  }
  if (f.tick === g.end || (landed && f.inZone)) settle(l, g, f, landed)
  return f
}
// Compare the reflected silhouettes on the *same* clock. Stretching each
// wing to fit would make an early or delayed copy indistinguishable. While
// drawing, only the unflown part comes from the release forecast. At closure
// the exact same test uses recorded samples exclusively.
export function harmonyBonus(l: Loom, g: Pattern, f: WingFrame) {
  if (g.broken || !f.inZone || f.origin < 0 || (!(f.caught & BLUE) && !predicted(f, g.link))) return 0
  const prior = l.prior[g.i]
  let square = 0,
    peak = 0
  for (let j = 1; j < 32; j++) {
    const tick = at(g, j / 32)
    const blue = tick < prior.start || tick >= prior.tick ? 0 : l.ghost[tick]
    const gold = tick < f.origin || tick >= f.land ? 0 : tick <= f.tick ? l.frames[tick].y : forecast(f, tick)
    square += (gold - blue) ** 2
    peak = Math.max(peak, gold)
  }
  const error =
    0.6 * Math.sqrt(square / 31) +
    0.25 * Math.abs(peak - l.ghost[prior.peak]) +
    (0.15 * Math.abs(f.land - prior.tick)) / (g.end - g.start)
  if (error <= PERFECT_ERROR) return PERFECT_BONUS
  return 10 * Math.round(13 * clamp(1 - (error - PERFECT_ERROR) / 0.105, 0, 1))
}
function settle(l: Loom, g: Pattern, f: WingFrame, closed: boolean) {
  const i = g.i
  const caught = closed ? f.caught : 0
  const solo = double(i) * g.gold.reduce((n, s, j) => n + ((caught >> j) & 1) * s.value, 0)
  const joined = !!(caught & BLUE)
  const rescue = joined && g.broken
  const start = f.origin >= 0 ? f.origin : g.start
  let peak = start
  for (let j = start + 1; j <= f.tick; j++) if (l.frames[j].y > l.frames[peak].y) peak = j
  const clutch = rescue && f.streak >= 2 && l.patterns.filter(p => p.broken).length <= 2
  if (!joined) f.streak = 0
  else if (!rescue) f.streak++
  f.best = Math.max(f.best, f.streak)
  const factor = double(i) * multiplier(f.streak)
  const bonus = joined ? harmonyBonus(l, g, f) : 0
  const perfect = bonus === PERFECT_BONUS
  const harmony = factor * bonus
  const relay = !joined ? 0 : rescue ? RESCUE_PAY[f.saves] : g.link.value * factor + harmony
  if (joined) {
    f.joined |= 1 << i
    f.knots++
    if (rescue) {
      f.rescued |= 1 << i
      f.saves++
    }
    if (perfect) f.perfect |= 1 << i
    if (clutch) f.clutch |= 1 << i
  }
  if (solo || relay) f.hits++
  f.relay += relay
  f.solo += solo
  f.gates++
  f.near = f.ready = false
  const miss = joined
    ? undefined
    : closed
      ? solo
        ? 'blue'
        : 'empty'
      : f.origin >= 0
        ? 'late'
        : f.early >= 0
          ? 'early'
          : 'idle'
  l.stitches.push({
    i,
    start,
    tick: f.tick,
    closed,
    solo,
    relay,
    rescue,
    caught,
    peak,
    harmony,
    perfect,
    clutch,
    miss
  })
}
function run(l: Loom, t: Tape) {
  let edge = 0
  for (let j = 0; j < END; j++) {
    if (t.edges[edge] === j) edge++
    advance(l, !!(edge % 2))
  }
  return l
}

export function loom(s: Session, complete = true) {
  // The prior's gold path never depends on its predecessor. A blue-only score
  // is remembered by the previous join mask, so no recursive history is needed.
  const prev = run(blankLoom(s.prior.params), s.prior)
  const l = blankLoom(s.input.params)
  l.ghost = Float64Array.from(prev.frames, f => f.y)
  l.prior = prev.stitches
  for (const g of l.patterns) {
    const a = prev.stitches[g.i]
    g.broken = !a.closed || (!a.solo && !((s.priorKnots ?? 0) & (1 << g.i)))
    g.tip = a.peak
    const [u, stray] = links[g.i]
    const tick = at(g, u)
    const scale = g.i === 0 ? 0.42 : g.i === 1 ? 0.72 : 0.9
    const x = clamp(l.ghost[tick] * scale, 0.2, stray - 0.055)
    g.link = { tick, x: g.broken ? stray : x, value: g.broken ? RESCUE_PAY[0] : UNION }
  }
  return complete ? run(l, s.input) : l
}

// A real input tape, also used in attract mode. No bonus flags or fabricated geometry.
export function pilot(margin = 0.45, delay = 0) {
  return playBeats(() => [margin, delay])
}
function playBeats(timing: (i: number) => number[]) {
  const l = blankLoom(STANDARD)
  const cues = l.patterns.map(g => timing(g.i))
  const edges: number[] = []
  let held = false
  while (l.frames.length <= END) {
    const f = l.frames.at(-1)!
    const g = l.patterns[f.gates]
    const [margin, delay] = cues[f.gates] ?? cues[0]
    const press: boolean =
      !!g &&
      f.tick >= g.start + delay &&
      (f.tick === g.start + delay || (held && f.land < g.end - (g.end - g.open) * margin))
    if (held !== press) edges.push(f.tick)
    held = press
    advance(l, held)
  }
  return tape(edges)
}
export const demoWing = () =>
  playBeats(i => [
    [0.56, 0.23, 0.72, 0.37, 0.61, 0.25, 0.68, 0.33, 0.53][i],
    [0, 8, 10, 18, 0, 18, 6, 8, 0][i]
  ])
export const rescueList = (mask = 0) =>
  beats.flatMap((_, i) => (mask & (1 << i) ? [String(i + 1).padStart(2, '0')] : [])).join(' · ')
