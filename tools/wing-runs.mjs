// Every edge is reachable on a 60 Hz display. No stored scores or game flags.
import { demoWing, loom, pilot, tape } from '../src/stitch.ts'

export const demo = demoWing()
const wide = pilot(0.18)
function path(first, third) {
  const edges = Array.from({ length: 9 }, (_, i) => {
    const t = i < 2 ? first : wide
    return i === 2 && !third ? [962, 1340] : t.edges.slice(i * 2, i * 2 + 2)
  }).flat()
  return tape(edges.map(t => Math.round(t / 2) * 2))
}
export const torn = path(demo, false)
export const mend = path(demo, true)
export const mirror = path(demo, true)
export const reach = path(wide, true)
export const takes = [torn, mend, mirror, reach]
export const models = []
for (const [i, input] of takes.entries()) {
  const prior = i ? takes[i - 1] : demo
  models.push(loom({ input, prior, demo: !i, priorKnots: models[i - 1]?.frames.at(-1).joined }))
}
export const resultOf = r => [r.hits, r.knots, r.solo, r.relay, r.rescued, r.clutch, r.perfect]
