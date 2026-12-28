import { END, RULES, SEED, demoPilot, capture, trail, wake, replay, course } from '../src/physics.ts'
export const incoming = prior => wake(trail(prior))
export const fly = (tape, prior, params) => replay(tape, incoming(prior), params)
export const stats = f => [f.hits, f.knots, f.solo, f.relay]
export function assisted(prior, pass = [], miss = [], period = 18, response = 0.168, look = 20) {
  let held = false
  return capture(
    (f, g, w) => {
      if (f.tick % period === 0) {
        const n = f.gates + 1
        const skip = pass.includes(n)
        const left = g.tick - f.tick
        const seek = !skip && left > RULES.cut && !f.ready
        const target = seek
          ? w[Math.max(g.tick - RULES.open, Math.min(g.tick - RULES.cut, f.tick + look))]
          : g.y + (miss.includes(n) ? (g.y > 0.5 ? -0.165 : 0.165) : 0)
        held = f.y + response * f.v > target
      }
      return held
    },
    incoming(prior),
    SEED
  )
}
export function result(input, prior) {
  const a = fly(input, prior)
  return [
    input.edges[0],
    input.edges[1],
    input.edges.length,
    ...stats(a[END]),
    ...course().map(g =>
      a[g.tick].knots > a[g.tick - 1].knots
        ? 'K'
        : a[g.tick].hits === a[g.tick - 1].hits
          ? 'M'
          : Math.abs(a[g.tick].y - g.y) < 0.032
            ? 'C'
            : 'P'
    )
  ]
}
export const demo = demoPilot()
export const warmup = assisted(demo, [3, 4], [], 30, 0.15, 30)
export const comeback = assisted(warmup, [], [4], 26, 0.13, 24)
export const sweep = assisted(comeback, [], [], 28, 0.15, 18)
