import * as m from '../src/physics.ts'
import * as old from '../src/legacy.ts'
import { chain } from './chain.mjs'
export const options = [
  { ...m.RULES, rate: 1.35, loss: 0.14, turn: 4.6, width: 0.077, offset: 0.085, open: 366, cut: 45 },
  m.RULES,
  { ...m.RULES, rate: 0.74, loss: 0.31, turn: 13, width: 0.046, offset: 0.16, open: 277, cut: 61 }
]
export function probe(t, inputs) {
  const solo = m.capture(m.makePilot(false, t), m.noWind, m.SEED, m.STANDARD, t)
  const rows = []
  for (const path of inputs) {
    const wind = m.wake(path, m.SEED, t)
    const active = m.capture(m.makePilot(true, t), wind, m.SEED, m.STANDARD, t)
    const a = m.replay(active, wind, active.params, t),
      b = m.replay(solo, wind, solo.params, t)
    const x = a[m.END],
      y = b[m.END]
    rows.push([x.hits, x.solo, x.knots, x.relay, y.solo, y.knots, y.relay, y.hits])
  }
  return rows
}
export const oldPaths = chain().map(edges => old.trail({ seed: 909, edges, params: old.STANDARD }))
export const extreme = [
  m.demoPilot(),
  m.capture(f => f.y + 0.2 * f.v > 0.146, m.noWind),
  m.capture(f => Math.floor((f.tick + 36) / 169) % 2 === 0, m.noWind)
].map(t => m.trail(t))
export function overrun(core, t) {
  const f = core.initial(),
    gates = core.course()
  while (f.tick < 120) core.step(f, true, gates, core.noWind, core.STANDARD, t)
  const at = f.y
  while (f.v < 0) core.step(f, false, gates, core.noWind, core.STANDARD, t)
  return [f.tick - 120, +(at - f.y).toFixed(5)]
}
export function liveChain(t) {
  let path = m.trail(m.demoPilot())
  const routes = []
  for (let i = 0; i < 35; i++) {
    const w = m.wake(path, m.SEED, t)
    const a = m.capture(m.makePilot(true, t), w, m.SEED, m.STANDARD, t)
    const edges = a.edges.map((x, n) => (x && i > 0 ? x + (((i * 37 + n * 13) % 9) - 4) : x))
    path = m.trail({ ...a, edges }, t)
    routes.push(path)
  }
  return routes
}
export function summarize(rows) {
  const means = rows[0].map((_, i) => +(rows.reduce((a, row) => a + row[i], 0) / rows.length).toFixed(2))
  return {
    means,
    advantage: rows.filter(r => r[2] >= r[5] + 3).length,
    free: rows.filter(r => r[5] >= 8).length
  }
}
