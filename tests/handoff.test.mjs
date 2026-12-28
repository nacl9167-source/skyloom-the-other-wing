import { it, expect } from 'vitest'
import * as old from '../src/legacy.ts'
import { chain } from './chain.mjs'
it('reproduces the previous 35 handoffs on the original physics', () => {
  const solo = old.capture(old.makePilot(false), old.noWind)
  const knots = chain().map(edges => old.replay(solo, old.trail({ ...solo, edges }))[old.END].knots)
  const path = old.replay(solo, old.trail(old.demoPilot()))
  console.log(
    'Original',
    knots.join(' '),
    knots.filter(n => n >= 8).length,
    knots.filter(n => n === 9).length,
    'false promise',
    path.slice(0, 420).find(f => f.charge >= 0.72)?.tick,
    path[419].charge
  )
  expect(knots.filter(n => n >= 8)).toHaveLength(24)
  expect(knots.filter(n => n === 9)).toHaveLength(12)
  expect(path[419].charge).toBeLessThan(0.72)
})

import * as now from '../src/physics.ts'
import { probe, summarize, liveChain, oldPaths, extreme, overrun, options } from './probe.mjs'
const { END, SEED, STANDARD, RULES, noWind, course, wake, capture, makePilot, replay, trail } = now
it('compares three tuning profiles on both the historical paths and fresh chains', () => {
  for (const tuning of options) {
    const prior = summarize(probe(tuning, oldPaths))
    const next = summarize(probe(tuning, liveChain(tuning)))
    console.log('Rate / decay / turn', tuning.rate, tuning.loss, tuning.turn, JSON.stringify({ prior, next }))
    expect(prior.means[7]).toBe(9)
    if (tuning === RULES) {
      for (const result of [prior, next]) {
        expect(result.advantage).toBe(35)
        expect(result.free).toBe(0)
        expect(result.means[2]).toBeGreaterThan(8.5)
        expect(result.means[3] - result.means[6]).toBeGreaterThan(5000)
      }
    }
  }
})
it('rejects camping on a fixed relay line and rewards changing the actual controls', () => {
  const tape = capture(makePilot(true), wake(extreme[0]))
  const counts = oldPaths.map(raw => replay(tape, wake(raw))[END].knots)
  expect(counts.filter(x => x <= 6).length).toBeGreaterThan(30)
  expect(
    new Set(oldPaths.map(raw => capture(makePilot(true), wake(raw)).edges.join(','))).size
  ).toBeGreaterThan(28)
})
it('no false readiness at any lit tick even if all future wind is removed', () => {
  let lit = 0,
    promises = 0,
    premature = 0
  const gates = course()
  const direct = capture(makePilot(false), noWind)
  for (const raw of [...oldPaths, ...liveChain(RULES), ...extreme]) {
    const wind = wake(raw)
    const tape = capture(makePilot(true), wind)
    for (const input of [direct, tape]) {
      const frames = replay(input, wind)
      for (const frame of frames) {
        if (frame.charge >= now.READY && !frame.ready) premature++
        if (!frame.ready) continue
        lit++
        const gate = gates[frame.gates]
        // Drop out right now. No use of the projected-reserve formula under test.
        let energy = frame.charge
        for (let tick = frame.tick; tick < gate.tick; tick++) energy -= RULES.loss / now.HZ
        if (energy < now.READY) throw Error('False promise at tick ' + frame.tick)
        if (!frames[frame.tick - 1].ready) {
          promises++
          const end = frames[gate.tick]
          if (end.hits > frame.hits && end.knots === frame.knots) throw Error('Unpaid promise ' + frame.tick)
        }
      }
    }
  }
  console.log('Guarantees', lit, promises, 'Premature lights prevented', premature)
  expect(promises).toBeGreaterThan(620)
  expect(lit).toBeGreaterThan(40000)
  expect(premature).toBeGreaterThan(1000)
})
it('brakes a one-second climb without destroying tap response', () => {
  const before = overrun(old),
    after = overrun(now, RULES)
  console.log('Overshoot in ticks / height', before, after)
  expect(before[0]).toBe(43)
  expect(after[0]).toBeLessThanOrEqual(22)
  expect(after[1]).toBeLessThan(before[1] * 0.45)
})
it('separates the three stages and doubles the last gate, even on a standing restart', () => {
  const gaps = course().map((g, i, gs) => g.tick - (gs[i - 1]?.tick || 0))
  expect(gaps.slice(2).every((v, i) => v < gaps[i + 1])).toBe(true)
  expect(now.aperture(6)).toBeLessThan(now.aperture(3))
  expect(now.knotValue(8, 9)).toBe(now.knotValue(7, 8) * 2)
  expect(now.knotValue(8, 1)).toBe(600)
})
it('replaying the original jittered inputs with current dynamics cannot trivialize the next turn', () => {
  const inputs = chain().map(edges => trail({ version: now.SCHEMA, seed: SEED, params: STANDARD, edges }))
  const results = summarize(probe(RULES, inputs))
  console.log('Same 35 tapes, new physics', JSON.stringify(results))
  expect(results.free).toBe(0)
  expect(results.advantage).toBe(35)
})
