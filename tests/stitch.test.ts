import { describe, expect, it } from 'vitest'
import { END, HZ, type Session, type Tape } from '../src/physics'
import { blank, handoff, ranked, restore, saveFlight, standing } from '../src/archive'
import {
  BLUE,
  advance,
  demoWing,
  forecast,
  loom,
  pilot,
  rescueList,
  tape,
  type Loom,
  MAX_DUO,
  UNION,
  RESCUE_PAY,
  PERFECT_BONUS,
  harmonyBonus,
  fixedCadence,
  fraction,
  HITSTOP
} from '../src/stitch'
import { shape } from '../src/butterfly'
import { challengeCode, decodeChallenge, challengeURL } from '../src/ticket'
import { fixedInputs, extraPeriods, pairs } from './wing-inputs'

const demo = demoWing()
const session = (input: Tape, prior = demo): Session => ({ input, prior, demo: prior === demo })
const last = (l: Loom) => l.frames[END]

describe('The other wing • 120 Hz', () => {
  it('never ranks an empty or stuck flight, but hands its exact failed arc on to the rescuer', () => {
    for (const input of [tape(), tape([0])]) {
      const b = blank()
      const s = session(input),
        f = last(loom(s))
      expect(f).toMatchObject({ solo: 0, relay: 0, joined: 0, hits: 0, knots: 0, gates: 9 })
      const r = saveFlight(b, s, f)
      const restored = restore(JSON.stringify(b))
      for (const track of ['solo', 'relay'] as const) {
        expect(ranked(restored, track)).toEqual([])
        expect(standing(restored, r, track).rank).toBe(0)
      }
      const next = { ...handoff(restored, demoWing), input: pilot(0.15) }
      expect(next).toEqual({ input: next.input, prior: input, demo: false, partner: r.id, priorKnots: 0 })
      const l = loom(next)
      expect(l.ghost).toEqual(Float64Array.from(loom(s).frames, p => p.y))
      expect(l.patterns.every(g => g.broken)).toBe(true)
      expect(last(l)).toMatchObject({ rescued: 511, joined: 511, knots: 9, clutch: 0, perfect: 0, best: 0 })
      expect(l.stitches.map(s => s.relay)).toEqual(RESCUE_PAY)
      expect(l.stitches.every((s, i) => s.relay < (i ? l.stitches[i - 1].relay : UNION))).toBe(true)
      expect(last(l).relay).toBeLessThan(UNION)
      const saved = saveFlight(restored, next, last(l))
      const reloaded = restore(JSON.stringify(restored))
      expect(ranked(reloaded, 'relay')).toMatchObject([{ rescued: 511, id: 2, partner: 1 }])
      expect(rescueList(saved.rescued)).toBe('01 · 02 · 03 · 04 · 05 · 06 · 07 · 08 · 09')
      expect(decodeChallenge(challengeCode(saved))).toMatchObject({ prior: input, relay: last(l).relay })
    }
  })
  it('strictly dominates both failed partners in all 45 pairs, on every beat, with identical Solo', () => {
    expect(pairs).toHaveLength(45)
    for (const { margin, delay } of pairs) {
      const q = pilot(margin, delay)
      const good = loom(session(q, q))
      expect(last(good)).toMatchObject({ relay: MAX_DUO, perfect: 511, knots: 9 })
      expect(fixedCadence(q)).toBe(false)
      for (const prior of [tape([0]), tape([])]) {
        const weak = loom(session(q, prior))
        expect(last(weak).relay).toBeLessThan(last(good).relay / 2)
        expect(last(weak).clutch).toBe(0)
        expect(weak.stitches.map(s => s.solo)).toEqual(good.stitches.map(s => s.solo))
        for (const g of weak.patterns) {
          const other = good.patterns[g.i]
          expect(g.broken).toBe(true)
          expect(g.link.tick).toBe(other.link.tick)
          expect(g.link.x).toBeGreaterThan(Math.max(0.55, other.link.x))
          expect(g.link.value).toBeLessThan(other.link.value)
          expect(weak.stitches[g.i].relay).toBeLessThan(good.stitches[g.i].relay)
          for (const star of g.gold)
            expect(Math.abs(fraction(g, star.tick) - fraction(g, g.link.tick)) * 445).toBeGreaterThan(31)
        }
      }
    }
  }, 20000)
  it('sweeps fixed frequencies, duties and phases against a skilled reference and both empty boards', () => {
    const total = (l: Loom) => last(l).solo + last(l).relay
    const best = total(loom(session(demo)))
    const blind = []
    const original = fixedInputs()
    expect(original).toHaveLength(435)
    const b = blank()
    for (const edges of [...original, ...fixedInputs(extraPeriods)]) {
      const s = session(tape(edges))
      const l = loom(s)
      const r = saveFlight(b, s, last(l))
      expect(r.practice).toBe(true)
      expect(challengeURL(r, 'https://example.org/')).toBe('')
      blind.push({ score: total(l), knots: last(l).knots, solo: last(l).solo, relay: last(l).relay })
    }
    for (const by of ['solo', 'relay'] as const) expect(ranked(restore(JSON.stringify(b)), by)).toEqual([])
    expect(b.runs).toHaveLength(32)
    const avg = blind.reduce((a, f) => a + f.score, 0) / blind.length
    const max = Math.max(...blind.map(b => b.score))
    const folds = Math.max(...blind.map(b => b.knots))
    console.log({ blind: blind.length, avg, max, folds, best })
    expect(folds).toBeLessThan(6)
    expect(avg).toBeLessThan(0.05 * best)
    expect(max).toBeLessThan(0.3 * best)
    expect(Math.max(...blind.map(b => b.solo))).toBeLessThan(8860 / 2)
    expect(Math.max(...blind.map(b => b.relay))).toBeLessThan(MAX_DUO / 4)
  }, 20000)
  it('keeps gold completely independent while the other wing changes duo outcomes', () => {
    const input = pilot(0.15)
    const flights = [demo, pilot(0.02), tape([0])].map(prior => loom(session(input, prior)))
    for (const l of flights) {
      expect(l.frames.map(f => [f.y, f.solo])).toEqual(flights[0].frames.map(f => [f.y, f.solo]))
      expect(last(l).solo).toBeGreaterThan(0)
    }
    expect(last(flights[0]).relay).not.toBe(last(flights[1]).relay)
    expect(last(flights[2]).relay).toBeLessThan(last(flights[0]).relay)
    expect(last(flights[2]).rescued).toBe(511)
    expect(last(loom(session(pilot(0.55), tape()))).rescued).toBe(0)
    const [a, b, c] = flights.map(l => shape(l, l.stitches[0]))
    expect(a.right).toEqual(b.right)
    expect(a.left).not.toEqual(b.left)
    expect(c.rescue).toBe(true)
    expect(c.left).not.toEqual(a.left)
    const solo = session(tape(pilot(0.85).edges.slice(2)), pilot(0.02))
    const book = blank()
    const r = saveFlight(book, solo, last(loom(solo)))
    expect(standing(book, r, 'solo').rank).toBe(1)
    expect(standing(book, r, 'relay').rank).toBe(0)
    expect(ranked(book, 'relay')).toHaveLength(0)
  })
  it('never profits from breaking a single stitch, even on a different flight and in the double finale', () => {
    const input = pilot(0.2)
    const intact = loom(session(input, pilot(0.4)))
    for (let i = 0; i < 9; i++) {
      const prior = pilot(0.4)
      prior.edges.splice(2 * i, 2)
      const mixed = loom(session(input, prior))
      expect(mixed.stitches[i]).toMatchObject({ rescue: true, perfect: false, harmony: 0, clutch: i >= 2 })
      expect(last(mixed).solo).toBe(last(intact).solo)
      expect(last(mixed).relay).toBeLessThan(last(intact).relay)
      expect(last(mixed).streak).toBe(8)
    }
  })
  it('keeps the whole first release band playable, including a distinct inner symmetry window', () => {
    const held = loom(session(tape([0])))
    const ready = held.frames.slice(1, held.patterns[0].end).filter(f => f.ready)
    expect(ready.length).toBeGreaterThanOrEqual(89)
    for (const f of ready) expect(loom(session(tape([0, f.tick]))).stitches[0].relay).toBeGreaterThan(0)
    const perfect = ready.filter(f => harmonyBonus(held, held.patterns[0], f) === PERFECT_BONUS)
    expect(perfect.length).toBeGreaterThanOrEqual(HZ * 0.15)
    expect(perfect.length).toBeLessThan(ready.length / 2)
    expect(held.frames[ready.at(-1)!.tick + 1].snap).toBe(ready.at(-1)!.tick + 1)
    expect(HITSTOP / HZ).toBe(0.05)
  })
  it('scores the enclosed cross-sections only at closure, never a late or abandoned loop', () => {
    const ref = loom(session(pilot(0.055)))
    expect(last(ref)).toMatchObject({ solo: 8860, knots: 9 })
    for (const g of ref.patterns) {
      const s = ref.stitches[g.i]
      expect(s.tick).toBeGreaterThanOrEqual(g.open)
      expect(s.tick).toBeLessThanOrEqual(g.end)
      expect(s.caught).toBe(BLUE | ((1 << g.gold.length) - 1))
      expect(ref.frames[s.tick - 1].solo + s.solo).toBe(ref.frames[s.tick].solo)
      for (const star of [...g.gold, g.link]) expect(ref.frames[star.tick].y).toBeGreaterThanOrEqual(star.x)
    }
    const short = loom(session(tape([0, 110, 225, 310])))
    expect(short.frames[110].caught & 1).toBe(1)
    expect(short.stitches[0].caught & 1).toBe(0)
    const late = loom(session(tape([0, 255])))
    expect(late.frames[255].land).toBeGreaterThan(late.patterns[0].end)
    expect(late.frames[255].caught & BLUE).toBe(BLUE)
    expect(late.stitches[0]).toMatchObject({ closed: false, caught: 0, solo: 0, relay: 0 })
    const muted = loom(session(pilot(0.15), tape()))
    const miss = loom(session(tape(), tape()))
    expect(last(muted).rescued).toBe(511)
    expect(last(miss).rescued).toBe(0)
  })
  it('projects the same arc that returns, including interrupted turns and the inclusive gate boundary', () => {
    const l = loom(session(tape([0])))
    const g = l.patterns[0]
    const releases = l.frames.slice(1, g.end).filter(f => f.ready)
    const first = releases[0].tick,
      end = releases.at(-1)!.tick
    for (const at of [first - 1, first, first + 20, end, end + 1]) {
      const replay = loom(session(tape([0, at])))
      const f = l.frames[at]
      for (let k = at; k <= Math.min(g.end, f.land); k++)
        expect(replay.frames[k].y).toBeCloseTo(forecast(f, k), 12)
      expect(replay.stitches[0].closed).toBe(f.ready)
      if (f.ready) expect(replay.stitches[0].tick).toBe(f.land)
    }
    const s = loom(session(tape([0, 78, 119, 203])))
    expect(s.frames[120].y).toBeGreaterThan(s.frames[119].y)
    expect(s.stitches[0].tick).toBe(s.frames[203].land)
    expect(s.stitches[0].relay).toBeGreaterThan(0)
  })
  it('beats always pulling to the limit by reading the previous wing, with no false symmetry promises', () => {
    const mirror = loom(session(demo))
    const wide = loom(session(pilot(0.055)))
    expect(last(wide).solo).toBeGreaterThan(last(mirror).solo)
    expect(last(mirror).relay).toBeGreaterThan(last(wide).relay)
    expect(last(mirror).relay + last(mirror).solo).toBeGreaterThan(last(wide).relay + last(wide).solo)
    expect(last(mirror).relay).toBe(MAX_DUO)
    const r = saveFlight(blank(), session(demo), last(mirror))
    expect(decodeChallenge(challengeCode(r))?.relay).toBe(MAX_DUO)
    expect(decodeChallenge(challengeCode({ ...r, relay: MAX_DUO + 1 }))).toBeUndefined()
    const held = loom(session(tape([0])))
    for (const g of held.patterns) {
      let lit = 0
      for (const f of held.frames.slice(g.start + 1, g.end)) {
        if (!f.ready) continue
        const preview = harmonyBonus(held, g, f)
        const actual = loom(session(tape([g.start, f.tick]))).stitches[g.i]
        const factor = g.i >= 6 ? 2 : 1
        expect(actual.harmony).toBe(preview * factor)
        expect(actual.perfect).toBe(preview === PERFECT_BONUS)
        if (actual.perfect) lit++
      }
      expect(lit).toBeGreaterThanOrEqual(12)
      if (g.i < 8) {
        const gap = held.patterns[g.i + 1].start - g.end
        expect(gap).toBeGreaterThan(HITSTOP)
        expect(gap).toBeLessThan(HZ / 2)
      }
    }
  }, 20000)
  it('distinguishes an abandoned stroke, a snapped return, a missed blue star and inactivity', () => {
    const first = (edges: number[]) => loom(session(tape(edges))).stitches[0]
    expect(first([0, 58]).miss).toBe('early')
    expect(first([0, 255]).miss).toBe('late')
    expect(first([0]).miss).toBe('late')
    expect(first([]).miss).toBe('idle')
    expect(loom(session(pilot(0.9), pilot(0.02))).stitches.some(s => s.miss === 'blue')).toBe(true)
    expect(first([0, 58, 78, 207]).miss).toBeUndefined()
  })
  it('matches a whole tape after irregular batches of live ticks and a mixed rescue handoff', () => {
    const prior = pilot(0.35)
    prior.edges.splice(4, 2)
    prior.edges.splice(10, 2)
    const s = session(pilot(0.25), prior)
    const l = loom(s, false)
    const edges = new Set(s.input.edges)
    let held = false,
      n = 0
    expect(HZ).toBe(120)
    expect(END).toBe(4320)
    for (let t = 0; t < END;) {
      const count = [1, 7, 2, 3, 1, 15][n++ % 6]
      for (let j = 0; j < count && t < END; j++, t++) {
        if (edges.has(t)) held = !held
        advance(l, held)
      }
    }
    const b = blank()
    saveFlight(b, s, last(l))
    const replay = loom(restore(JSON.stringify(b)).runs[0])
    expect(replay.frames).toEqual(l.frames)
    expect(replay.stitches).toEqual(l.stitches)
    expect(rescueList(last(l).rescued)).toBe('03 · 07')
    expect(l.stitches.filter(x => x.rescue).map(x => x.i)).toEqual([2, 6])
    expect(l.stitches.filter(x => x.clutch).map(x => x.i)).toEqual([2, 6])
    for (const s of l.stitches.filter(x => x.rescue)) {
      const streak = l.frames[s.tick - 1].streak
      expect(streak).toBeGreaterThanOrEqual(2)
      expect(l.frames[s.tick].streak).toBe(streak)
      expect(l.frames[l.stitches[s.i + 1].tick].streak).toBe(streak + 1)
    }
  })
})
