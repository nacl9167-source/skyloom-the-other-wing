import { expect, describe, it } from 'vitest'
import { blank, currentBoard, handoff, LIMIT, restore, saveFlight, toggleAt, validTape } from '../src/archive'
import {
  capture,
  course,
  demoPilot,
  END,
  HZ,
  initial,
  makePilot,
  noWind,
  replay,
  STANDARD,
  step,
  trail,
  wake,
  RULES,
  knotValue
} from '../src/physics'

const prior = demoPilot()
const wind = wake(trail(prior))
const input = capture(makePilot(true), wind)
const first = { input, prior, demo: true }
const frames = replay(input, wind)
const end = frames[END]

describe('Archive and handoff', () => {
  it('recreates each wind from the exact preceding tape and uses the demo only on first launch', () => {
    const book = blank()
    expect(handoff(book)).toMatchObject({ prior, demo: true, partner: 0 })
    saveFlight(book, first, end)
    const second = handoff(restore(JSON.stringify(book)))
    expect(second).toMatchObject({ prior: input, demo: false, partner: 1 })
    expect(trail(second.prior)).toEqual(Float64Array.from(frames, f => f.y))
  })
  it('rolls over at local midnight without discarding the previous pilot', () => {
    const today = +new Date(2026, 11, 26, 23, 59, 59, 999)
    const book = blank()
    saveFlight(book, first, end, today)
    expect(currentBoard(book, today)).toHaveLength(1)
    expect(currentBoard(book, today + 1)).toHaveLength(0)
    saveFlight(book, first, end, today + 1)
    expect(currentBoard(book, today + 1).map(s => s.id)).toEqual([2])
    expect(book.runs.length).toBe(2)
  })
  it('bounds storage and keeps daily scores independent from the replay queue', () => {
    const book = blank()
    saveFlight(book, first, end)
    for (let i = 0; i < LIMIT + 7; i++) saveFlight(book, first, { ...end, relay: 0, solo: i })
    expect(book.runs).toHaveLength(LIMIT)
    expect(currentBoard(book)).toHaveLength(10)
    expect(currentBoard(book)[0].id).toBe(1)
    expect(currentBoard(book)[1].id).toBe(book.serial)
    const s = book.runs.at(-1)!
    expect(replay(s.input, wake(trail(s.prior)))[END]).toEqual(end)
  })
  it('rejects malformed recordings without preventing startup', () => {
    expect(restore('not json')).toEqual(blank())
    const book = blank()
    saveFlight(book, first, end)
    book.runs[0].input = { ...input, edges: [0, 1, 1] }
    expect(restore(JSON.stringify(book)).runs).toHaveLength(0)
    expect(validTape({ ...input, edges: [END] })).toBeFalsy()
  })
})

describe('Fixed step and inspector controls', () => {
  it('preserves edge parity under sub-tick taps', () => {
    const edges: number[] = []
    for (const t of [0, 1, 1, 2, 7, 7, 7]) toggleAt(edges, t)
    expect(edges).toEqual([0, 2, 7])
    expect(validTape({ ...input, edges })).toBeTruthy()
  })
  it('uses the seed to derive the nine gates, all inside one fixed 36s flight', () => {
    expect(END / HZ).toBe(36)
    expect(course()).toHaveLength(9)
    expect(course(3)).not.toEqual(course(4))
    expect(course().every(g => g.tick > 0 && g.tick < END)).toBe(true)
    expect(replay(prior, noWind)[END].hits).toBe(9)
  })
  it('awards wind exactly once at each crossing and caps the charge', () => {
    expect(frames.every(f => f.charge <= 1 && f.charge >= 0)).toBe(true)
    for (const g of course()) {
      const a = frames[g.tick - 1],
        b = frames[g.tick]
      expect(b.charge).toBe(0)
      expect(b.relay - a.relay).toBe(knotValue(a.gates, b.streak))
      expect(b.knots - a.knots).toBe(1)
    }
    expect(end.knots).toBe(9)
  })
  it('isolates flow, gravity and lift overrides without mutating the tape', () => {
    const snapshot = JSON.stringify(input)
    const off = replay(input, wind, { ...STANDARD, flow: 0 })
    expect(off[END].relay).toBe(0)
    expect(off[END].solo).toBe(end.solo)
    expect(off.map(f => f.y)).toEqual(frames.map(f => f.y))
    for (const key of ['gravity', 'lift'] as const) {
      const override = { ...STANDARD, [key]: STANDARD[key] * 1.1 }
      expect(replay(input, wind, override)[300].y).not.toEqual(frames[300].y)
    }
    expect(JSON.stringify(input)).toBe(snapshot)
  })
  it('lower-frequency decisions still admit a full, high-scoring flight', () => {
    let held = false
    const slow = capture((f, g, w) => {
      if (f.tick % 30 === 0)
        held =
          f.y + 0.15 * f.v >
          (!f.ready && g.tick - f.tick >= RULES.cut
            ? w[Math.min(g.tick - RULES.cut, Math.max(g.tick - RULES.open, f.tick + 24))]
            : g.y)
      return held
    }, wind)
    const a = replay(slow, wind)[END]
    expect(slow.edges.length).toBeLessThan(90)
    expect(a.hits).toBe(9)
    expect(a.solo).toBeGreaterThan(8100)
    expect(a.knots).toBeGreaterThanOrEqual(7)
  })
  it('simulates live increments and playback identically, including every edge and the last tick', () => {
    const f = initial(),
      gates = course()
    let held = false
    for (let i = 0; i < END; i++) {
      if (input.edges.includes(i)) held = !held
      step(f, held, gates, wind, STANDARD)
      expect(f).toEqual(frames[i + 1])
    }
    step(f, false, gates, wind, STANDARD)
    expect(f).toEqual(end)
  })
})
