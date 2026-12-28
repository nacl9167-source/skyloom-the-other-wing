import { expect, it, vi, afterEach } from 'vitest'
import { Trials, TRIAL_SLOT, readCounts } from '../src/trials'
import { demoWing, loom, tape, pilot, type Loom } from '../src/stitch'
import { END } from '../src/physics'
import { SLOT } from '../src/archive'

afterEach(() => vi.unstubAllGlobals())

function station() {
  const map = new Map([[SLOT, 'untouched']])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value)
  })
  return map
}
function feed(t: Trials, l: Loom, retry = false) {
  t.begin(retry)
  for (const s of l.stitches) t.stitch(s, l.patterns[s.i].broken)
  t.finish(l.frames[END])
}
const paired = loom({ input: demoWing(), prior: demoWing(), demo: true })
const rescue = loom({ input: pilot(0.22), prior: tape(), demo: false })

it('stores only bounded counters, counts one first fold per flight, and clears without affecting handoff', () => {
  const memory = station()
  const t = new Trials()
  const fail = loom({ input: tape([0, 50, 435]), prior: demoWing(), demo: true })
  feed(t, fail)
  feed(t, paired)
  feed(t, rescue, true)
  const end = paired.frames[END],
    saved = rescue.frames[END]
  expect(t.counts).toMatchObject({
    plays: 3,
    finished: 3,
    restarts: 1,
    firstTick: paired.stitches[0].tick,
    firstSum: paired.stitches[0].tick + rescue.stitches[0].tick,
    reached: 2,
    early: 1,
    late: 8,
    eligible: 18,
    perfect: 9,
    rescued: 9,
    solo: end.solo + saved.solo,
    duo: end.relay + saved.relay,
    bestSolo: saved.solo,
    bestDuo: end.relay
  })
  const restored = new Trials()
  expect(restored.counts).toEqual(t.counts)
  expect(Object.values(JSON.parse(memory.get(TRIAL_SLOT)!)).every(Number.isSafeInteger)).toBe(true)
  expect(memory.get(TRIAL_SLOT)!.length).toBeLessThan(512)
  restored.begin(false)
  restored.clear()
  restored.stitch(paired.stitches[0], false)
  restored.finish(end)
  expect(new Trials().counts).toEqual(readCounts(null))
  expect(memory.get(SLOT)).toBe('untouched')
})
it('includes played stitches from retries without counting unfinished totals or idle playback', () => {
  station()
  const t = new Trials()
  t.stitch(paired.stitches[0], false)
  t.finish(paired.frames[END])
  expect(t.counts).toEqual(readCounts(null))
  t.begin(false)
  t.stitch(paired.stitches[0], false)
  feed(t, rescue, true)
  expect(t.counts).toMatchObject({
    plays: 2,
    restarts: 1,
    finished: 1,
    reached: 2,
    eligible: 1,
    perfect: 1,
    duo: rescue.frames[END].relay
  })
})
it('ignores corrupt or inconsistent storage and keeps working in a blocked tab', () => {
  const empty = readCounts(null)
  for (const bad of [
    'bad',
    'null',
    '[]',
    '{}',
    JSON.stringify({ ...empty, early: -1 }),
    JSON.stringify({ ...empty, finished: 1 })
  ])
    expect(readCounts(bad)).toEqual(empty)
  expect(readCounts(JSON.stringify({ ...empty, id: 'ignored' }))).toEqual(empty)
  vi.stubGlobal('localStorage', {
    getItem() {
      throw Error('disabled')
    },
    setItem() {
      throw Error('full')
    }
  })
  const t = new Trials()
  feed(t, paired)
  expect(t.local).toBe(false)
  expect(t.counts.finished).toBe(1)
  t.clear()
  expect(t.counts).toEqual(empty)
})
