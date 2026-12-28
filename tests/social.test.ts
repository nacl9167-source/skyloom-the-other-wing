import { describe, it, expect } from 'vitest'
import jsQR from 'jsqr'
import * as original from '../src/legacy'
import {
  noWind,
  END,
  SCHEMA,
  demoPilot,
  capture,
  wake,
  trail,
  makePilot,
  replay,
  initial,
  course
} from '../src/physics'
import {
  blank,
  saveFlight,
  currentBoard,
  standing,
  resetDay,
  restore,
  handoff,
  validTape
} from '../src/archive'
import { playback, replayFrames, rawPath } from '../src/replay'
import { challengeCode, decodeChallenge, challengeURL, modules, receipt } from '../src/ticket'
import { Controls, MIN_LAUNCH, canIdle } from '../src/booth'
import { stateForWall } from '../src/events'
import { outcome } from '../src/outcome'
import { diagnose } from '../src/lab'
const example = demoPilot()
const w = wake(trail(example))
const input = capture(makePilot(true), w)
const frames = replay(input, w)
const session = { input, prior: example, demo: true }
const end = frames[END]
const first = saveFlight(blank(), session, end)
const scan = (payload: string) => {
  const matrix = modules(payload)
  const side = (matrix.length + 8) * 6
  const data = new Uint8ClampedArray(side * side * 4).fill(255)
  for (let y = 24; y < side - 24; y++)
    for (let x = 24; x < side - 24; x++) {
      if (matrix[Math.floor(y / 6) - 4][Math.floor(x / 6) - 4])
        data.fill(0, 4 * (y * side + x), 4 * (y * side + x) + 3)
    }
  return jsQR(data, side, side)?.data
}
describe('Fair standings', () => {
  it('keeps a zero flight as wind, including after restoring a polluted daily board', () => {
    const b = blank()
    const held = capture(() => true, w)
    const f = replay(held, w)[END]
    const zero = saveFlight(b, { ...session, input: held }, f)
    expect(zero).toMatchObject({ solo: 0, relay: 0, hits: 0, knots: 0 })
    expect(b.scores).toEqual([])
    expect(challengeURL(zero, 'https://example.org/game/')).toBe('')
    expect(stateForWall('finish', 1, 0, true, f, 0, 0, true).record).toBe(false)
    b.scores.push(zero) // A saved station from before the fix.
    const restored = restore(JSON.stringify(b))
    expect(restored.scores).toEqual([])
    expect(handoff(restored)).toEqual({ prior: held, partner: 1, demo: false, priorKnots: 0 })
    for (const by of ['solo', 'relay'] as const) {
      expect(currentBoard(b, Date.now(), by)).toEqual([])
      expect(standing(restored, zero, by)).toEqual({ rank: 0, gap: 0 })
    }
  })
  it('qualifies a gate-only score exclusively for solo and a knot for both tracks', () => {
    const b = blank()
    const aim = capture(makePilot(false), w)
    const solo = saveFlight(b, { ...session, input: aim }, replay(aim, w)[END])
    expect(solo).toMatchObject({ hits: 9, relay: 0 })
    expect(standing(b, solo, 'solo').rank).toBe(1)
    expect(standing(b, solo, 'relay').rank).toBe(0)
    expect(currentBoard(b, Date.now(), 'relay')).toHaveLength(0)
    const both = saveFlight(b, session, end)
    const restored = restore(JSON.stringify(b))
    expect(currentBoard(restored).map(s => s.id)).toEqual([solo.id, both.id])
    expect(currentBoard(restored, Date.now(), 'relay').map(s => s.id)).toEqual([both.id])
    expect(standing(restored, both, 'solo')).toEqual({ rank: 2, gap: solo.solo - both.solo })
    expect(standing(restored, both, 'relay')).toEqual({ rank: 1, gap: 0 })
  })
  it('keeps two independent stable orders and exact gaps beyond the top ten', () => {
    const b = blank()
    const r1 = saveFlight(b, session, { ...end, solo: 8300, relay: 0 })
    const r2 = saveFlight(b, session, { ...end, solo: 8300, relay: 8300 })
    const r3 = saveFlight(b, session, { ...end, solo: 8100, relay: 2000 })
    expect(standing(b, r2, 'solo')).toEqual({ rank: 2, gap: 0 })
    expect(standing(b, r1, 'solo')).toEqual({ rank: 1, gap: 0 })
    expect(standing(b, r3, 'solo')).toEqual({ rank: 3, gap: 200 })
    expect(standing(b, r3, 'relay')).toEqual({ rank: 2, gap: 6300 })
    for (let i = 0; i < 40; i++) saveFlight(b, session, { ...end, solo: 8400, relay: 3000 }, Date.now(), 511)
    expect(standing(b, r3, 'solo').rank).toBe(43)
    expect(currentBoard(b)).toHaveLength(10)
    expect(currentBoard(b, Date.now(), 'relay')[0].id).toBe(2)
    const next = handoff(b)
    resetDay(b)
    expect(currentBoard(b)).toHaveLength(0)
    expect(currentBoard(b, Date.now(), 'relay')).toHaveLength(0)
    expect(handoff(b)).toEqual(next)
  })
  it('keeps every single solo point when the previous player changes', () => {
    const empty = replay(input, noWind)
    expect(empty.map(f => f.solo)).toEqual(frames.map(f => f.solo))
    expect(empty[END].relay).toBe(0)
    expect(end.relay).toBe(8400)
  })
  it('breaks a streak at a missed gate and recovers on the next knot', () => {
    const x = course().map(g => ({ ...g }))
    x[5].y = frames[x[5].tick].y + 0.12
    const f = initial()
    const tape = [{ ...f }]
    let held = false
    const streak: number[] = []
    while (f.tick < END) {
      if (input.edges.includes(f.tick)) held = !held
      const i = f.gates
      step(f, held, x, w, input.params)
      tape.push({ ...f })
      if (i !== f.gates) streak.push(f.streak)
    }
    expect(streak).toEqual([1, 2, 3, 4, 5, 0, 1, 2, 3])
    expect(f.hits).toBe(8)
    expect(outcome(tape, tape[x[5].tick], x)).toMatchObject({ kind: 'miss', close: true, high: true })
    expect(outcome(tape, tape[x[6].tick], x)).toMatchObject({ kind: 'relay', recovered: true })
    expect(outcome(tape, tape[x[7].tick], x).recovered).toBe(false)
  })
})
import { step } from '../src/physics'
describe('Tape generations', () => {
  it('replays original data exactly and migrates a live station without ranking old scores', () => {
    const p = original.demoPilot(),
      wind = original.trail(p)
    const controls = original.capture(original.makePilot(true), wind)
    const baseline = original.replay(controls, wind)
    const r = { id: 1, time: Date.now(), demo: true, input: controls, prior: p, ...baseline[END] }
    const book = restore(JSON.stringify({ day: '2026-12-26', board: [r], runs: [r], serial: 1 }))
    const old = playback(book.runs[0])
    expect(book.runs).toHaveLength(1)
    expect(old.legacy).toBe(true)
    expect(old.frames.map(f => [f.y, f.v, f.solo, f.relay])).toEqual(
      baseline.map(f => [f.y, f.v, f.solo, f.relay])
    )
    expect(currentBoard(book)).toHaveLength(0)
    const current = playback({ ...handoff(book), input })
    expect(current.legacy).toBe(false)
    expect(current.ghost).toEqual(original.trail(controls))
    expect(current.wind).toEqual(wake(original.trail(controls)))
    expect(replayFrames({ ...controls, version: 1 }, wind)).toEqual(old.frames)
  })
  it('rejects unknown versions, preserves other good recordings', () => {
    const b = blank()
    saveFlight(b, session, end)
    saveFlight(b, session, end)
    const invalid = { ...input, version: SCHEMA + 1 }
    b.runs[0].input = invalid
    expect(validTape(invalid)).toBe(false)
    expect(() => rawPath(invalid)).toThrow()
    expect(restore(JSON.stringify(b)).runs.map(r => r.id)).toEqual([1])
  })
})
describe('Take-away', () => {
  const duo = { ...first, partner: 14, id: 15, prior: input, priorKnots: 511, demo: false }
  it('is readable by an independent offline QR decoder', () => {
    const code = receipt(duo)
    expect(scan(code)).toBe(code)
    expect(code).toContain('#014 x #015')
    expect(code).toContain('TOTAL ' + (duo.solo + duo.relay))
  })
  it('preserves the exact wind after a QR scan and discards query parameters', () => {
    const url = challengeURL(duo, 'https://example.org/game/?board=live#ignored')
    expect(url.startsWith('https://example.org/game/#relay=')).toBe(true)
    expect(scan(url)).toBe(url)
    const c = decodeChallenge(url.split('#relay=')[1])!
    expect(c).toMatchObject({ prior: duo.prior, partner: 14, pilot: 15, priorKnots: 511 })
    expect(playback({ ...c, input }).wind).toEqual(playback(duo).wind)
    for (const base of ['http://localhost:5000', 'http://127.0.0.1', 'http://[::1]:5000'])
      expect(challengeURL(duo, base)).toBe('')
  })
  it('bounds pathological controls and detects damage', () => {
    const edges = Array.from({ length: END }, (_, i) => i)
    const code = challengeCode({ ...duo, prior: { ...input, edges } })
    expect(code.length).toBeLessThan(800)
    expect(decodeChallenge(code)?.prior.edges).toEqual(edges)
    for (const bad of [
      '',
      'abc',
      code.slice(5),
      code.slice(0, 90) + '!!',
      code.slice(0, 22) + 'BB' + code.slice(24)
    ])
      expect(decodeChallenge(bad)).toBeUndefined()
    expect(decodeChallenge(challengeCode({ ...duo, prior: { ...input, edges: [] } }))?.prior.edges).toEqual(
      []
    )
  })
})
it('applies takeoff once, survives multiple sources and never writes a phantom edge', () => {
  const keys = new Controls(),
    edges: number[] = []
  keys.press('touch')
  keys.release('touch')
  expect(keys.apply(0, edges)).toBe(true)
  expect(keys.apply(MIN_LAUNCH - 1, edges)).toBe(true)
  expect(keys.apply(MIN_LAUNCH, edges)).toBe(false)
  keys.press('mouse')
  keys.press('space')
  keys.release('space')
  keys.apply(90, edges)
  keys.release('mouse')
  keys.apply(102, edges)
  expect(edges).toEqual([0, MIN_LAUNCH, 90, 102])
  expect(canIdle('handoff', false, false)).toBe(true)
  expect(canIdle('play', true, false)).toBe(false)
})
it('reports the true gate and caps live multiplier at four', () => {
  const f = frames[course()[7].tick]
  expect(stateForWall('flight', 15, 14, false, f, 255, 255)).toMatchObject({
    id: 15,
    partner: 14,
    gate: 9,
    knots: 8,
    streak: 8,
    factor: 4,
    final: false
  })
  expect(stateForWall('gate', 15, 14, false, end, 511, 511, true)).toMatchObject({
    gate: 9,
    knots: 9,
    final: true,
    record: true
  })
})
it('computes the inspector relay lab from original inputs', () => {
  expect(diagnose()).toMatchObject({ before: 24, after: 0, advantage: 35 })
})
it('preserves a touch that begins and ends between renders without extending a sampled press', () => {
  const c = new Controls(),
    edges: number[] = []
  c.press('finger')
  c.release('finger')
  for (let t = 356; t < 370; t++) c.apply(t, edges)
  c.press('finger')
  c.apply(371, edges)
  c.release('finger')
  c.apply(372, edges)
  expect(edges).toEqual([356, 362, 371, 372])
  c.press('finger')
  c.cancelPresses()
  expect(c.apply(373, edges)).toBe(false)
})
it('records release across a pause without losing the last physical edge', () => {
  const c = new Controls(),
    edges: number[] = []
  c.press('Space')
  expect(c.apply(0, edges)).toBe(true)
  c.cancelPresses()
  expect(c.apply(121, edges)).toBe(false)
  expect(c.apply(122, edges)).toBe(false)
  expect(edges).toEqual([0, 121])
})
