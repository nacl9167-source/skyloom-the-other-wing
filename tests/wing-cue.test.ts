import { describe, expect, it } from 'vitest'
import { HZ, END, type Tape } from '../src/physics'
import { loom, demoWing, tape, advance, pilot } from '../src/stitch'
import { releaseCue } from '../src/wing-cue'

// One fixed input rule, changing only the cue being followed. The real input
// tape is then replayed by the game, independently of any UI or prompt code.
function follow(prior: Tape, lagMs: number, old = false) {
  const input = tape()
  const session = { input, prior, demo: true }
  const l = loom(session, false)
  let held = false,
    lift = -1
  for (let tick = 0; tick < END; tick++) {
    const prev = l.frames[tick]
    const g = l.patterns[prev.gates]
    if (tick === g?.start) {
      held = true
      input.edges.push(tick)
    }
    if (tick === lift) {
      held = false
      input.edges.push(tick)
    }
    const f = advance(l, held)
    if (held && lift < tick && (old ? f.ready : releaseCue(g, f))) {
      lift = f.tick + Math.round((lagMs * HZ) / 1000)
    }
  }
  const replay = loom(session)
  expect(replay.stitches).toEqual(l.stitches)
  return replay.stitches
}

describe('Follow the gold ring', () => {
  it('reproduces the early gold ring on the fixed demo and checks the actual settlements', () => {
    const old = follow(demoWing(), 200, true)
    expect(old.filter(s => s.miss === 'blue').map(s => s.i + 1)).toEqual([2, 4, 6, 9])
    const current = follow(demoWing(), 200)
    expect(current.every(s => s.relay > 0)).toBe(true)
    expect(current[0].tick / HZ).toBeLessThan(3)
    expect(current.some(s => !s.perfect)).toBe(true)
  })
  it('never asks an on-time player to let go before blue is actually inside', () => {
    for (const prior of [demoWing(), tape(), pilot(0.06), pilot(0.9)]) {
      const results = follow(prior, 0)
      expect(results.every(s => s.relay > 0)).toBe(true)
    }
  })
  it('keeps the time limit for someone holding too long on a rescue', () => {
    const results = follow(tape(), 200)
    expect(results.slice(0, 2).every(s => s.rescue)).toBe(true)
    expect(results.some(s => s.miss === 'late')).toBe(true)
  })
  it('silences hold, return and inter-wing frames even when old data carries over', () => {
    const l = loom({ input: demoWing(), prior: demoWing(), demo: true })
    const cues = l.frames.filter(f => releaseCue(l.patterns[f.gates], f))
    expect(cues.length).toBeGreaterThan(0)
    expect(
      cues.every(f => f.origin >= 0 && f.release < 0 && f.inZone && f.tick > l.patterns[f.gates].start)
    ).toBe(true)
  })
})
