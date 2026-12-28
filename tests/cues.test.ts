import { describe, it, expect } from 'vitest'
import { field, openingHint, rescueCue, windBloom, GUIDE_TICKS, BURST_TICKS } from '../src/cues'
import {
  initial,
  END,
  HZ,
  TOP,
  FLOOR,
  course,
  READY,
  capture,
  demoPilot,
  makePilot,
  replay,
  trail,
  wake
} from '../src/physics'

const gates = course()
const wind = wake(trail(demoPilot()))
const pilot = capture(makePilot(true), wind)
const frames = replay(pilot, wind)

describe('Every-pilot assistance', () => {
  it('cues sustained edge pressure before gate one and clears on the first correction', () => {
    for (const held of [true, false]) {
      const run = replay(
        capture(f => held || f.tick < 48, wind),
        wind
      )
      const touch = run.findIndex(f => f.y === (held ? TOP : FLOOR))
      const alert = touch + Math.round(0.85 * HZ)
      expect(alert).toBeLessThan(gates[0].tick)
      expect(rescueCue(run, touch + 15, held)).toBeUndefined()
      if (held) expect(rescueCue(run, 2 * HZ, true)).toEqual({ direction: 'dive', pulse: false })
      expect(rescueCue(run, alert, held)).toEqual({ direction: held ? 'dive' : 'climb', pulse: true })
      expect(rescueCue(run, alert, !held)).toBeUndefined()
      expect(rescueCue(run, END, held)).toBeUndefined()
    }
    expect(frames.some(f => rescueCue(frames, f.tick, true) || rescueCue(frames, f.tick, false))).toBe(false)
  })
  it('has exactly two 1.5 s windows before the five second mark, with no later reminders', () => {
    const hints = frames.map(f => openingHint(true, f.tick, gates))
    expect(GUIDE_TICKS).toBe(HZ * 1.5)
    for (const gate of [0, 1]) expect(hints.filter(h => h?.gate === gate)).toHaveLength(GUIDE_TICKS)
    expect(hints.slice(HZ * 5).every(h => !h)).toBe(true)
    expect(frames.every(f => !openingHint(false, f.tick, gates))).toBe(true)
  })
  it('fades gradually and resets at the right gate', () => {
    for (const begin of [0, gates[0].tick]) {
      const alpha = (n: number) => openingHint(true, begin + n, gates)?.alpha
      expect(alpha(0)).toBe(0)
      expect(alpha(20)).toBe(1)
      expect(alpha(122)).toBe(1)
      expect(alpha(154)).toBeLessThan(0.5)
      expect(alpha(179)).toBeLessThan(0.01)
      expect(alpha(180)).toBeUndefined()
    }
  })
  it('distinguishes the 72% crossing from full charge even during random access', () => {
    const samples = [0, READY - 0.01, READY, READY + 0.01, 1, 0].map(charge => ({
      ...initial(),
      charge,
      ready: charge >= READY
    }))
    expect(windBloom(samples, 1)).toBe(0)
    expect(windBloom(samples, 2)).toBe(1)
    expect(windBloom(samples, 4)).toBeLessThan(1)
    expect(windBloom(samples, 5)).toBe(0)
    expect(windBloom(samples, 2)).toBe(1)
    expect(windBloom(Array(BURST_TICKS + 1).fill(samples[4]), BURST_TICKS)).toBe(0)
  })
  it('shows a bloom on each stored-wind approach without affecting replay state', () => {
    const first = frames.findIndex(f => f.ready)
    expect(first).toBeGreaterThan(0)
    expect(first).toBeGreaterThan(2 * HZ)
    expect(first).toBeLessThan(3 * HZ)
    for (let i = 0; i < 9; i++) {
      const start = i ? gates[i - 1].tick : 0
      expect(frames.slice(start, gates[i].tick).some(f => windBloom(frames, f.tick) === 1)).toBe(true)
      expect(windBloom(frames, gates[i].tick)).toBe(0)
    }
    expect(frames).toEqual(replay(pilot, wind))
    expect(frames[END]).toMatchObject({ solo: 8222, relay: 8400, hits: 9, knots: 9 })
  })
  it.each([
    [1440, 900],
    [1280, 720],
    [390, 844]
  ])('places hints along the visible approach at %i × %i', (w, h) => {
    const { anchor, vertical, horizontal } = field(w, h)
    for (const gate of gates.slice(0, 2)) {
      const t = gate.tick - (gate === gates[0] ? 3.5 : 3.9) * HZ + GUIDE_TICKS * 0.65
      expect(anchor + (gate.tick - t) * horizontal).toBeLessThan(w)
      expect(h * 0.5 + (gate.y - 0.5) * vertical).toBeGreaterThan(h * 0.25)
    }
  })
})
