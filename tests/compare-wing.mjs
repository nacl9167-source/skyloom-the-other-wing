// Comparison of recorded controls at 120 Hz, independent of browser timing.
// The M4 replay of the 45 C2 tapes is a portability check, not a native M4 pilot.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { baseline, revisions } from './wing-baselines.mjs'
import { fixedInputs, extraPeriods, pairs } from './wing-inputs.ts'
import * as C2 from '../src/stitch.ts'
import { HZ } from '../src/physics.ts'
import * as book from '../src/archive.ts'

const original = baseline('c')
const m4 = baseline('m4')
const C = await original.load('stitch')
const M = await m4.load('physics')
const m4Book = await m4.load('archive')
const cBook = await original.load('archive')
const wing = (game, archive) => ({
  demo: game.demoWing(),
  tape: game.tape,
  archive,
  game,
  fly: (input, prior) => game.loom({ input, prior, demo: false }).frames
})
const courses = {
  m4: {
    demo: M.demoPilot(),
    tape: edges => ({ version: M.SCHEMA, seed: M.SEED, params: M.STANDARD, edges }),
    archive: m4Book,
    fly: (input, prior) => M.replay(input, M.wake(M.trail(prior)))
  },
  c: wing(C, cBook),
  c2: wing(C2, book)
}
const round = n => Math.round(n * 100) / 100
const mean = xs => round(xs.reduce((a, b) => a + b, 0) / xs.length)
const span = xs => (xs.length ? [Math.min(...xs), Math.max(...xs)] : [])
const stats = xs => ({ range: span(xs), mean: mean(xs) })
const total = f => f.solo + f.relay
const grid = fixedInputs(),
  extra = fixedInputs(extraPeriods)

function mechanical(course, inputs) {
  const { demo, tape, archive, fly } = course
  const b = archive.blank()
  const flights = inputs.map(edges => {
    const input = tape(edges)
    const f = fly(input, demo)[M.END]
    archive.saveFlight(b, { input, prior: demo, demo: true }, f)
    return f
  })
  const restored = archive.restore(JSON.stringify(b))
  return {
    runs: inputs.length,
    avgTotal: mean(flights.map(total)),
    maxTotal: Math.max(...flights.map(total)),
    maxSolo: Math.max(...flights.map(f => f.solo)),
    maxDuo: Math.max(...flights.map(f => f.relay)),
    maxKnots: Math.max(...flights.map(f => f.knots)),
    positive: flights.filter(f => total(f) > 0).length,
    soloEntries: archive.ranked(restored, 'solo').length,
    duoEntries: archive.ranked(restored, 'relay').length
  }
}
function fairness(course) {
  const { game, tape, fly } = course
  const rows = pairs.map(({ margin, delay }) => {
    const q = tape((game ?? C2).pilot(margin, delay).edges)
    const [good, held, idle] = [q, tape([0]), tape([])].map(prior => fly(q, prior).at(-1))
    assert.equal(held.solo, good.solo)
    assert.equal(idle.solo, good.solo)
    return [margin, delay, good.solo, good.relay, held.relay, idle.relay]
  })
  const failures = key => {
    const gains = rows.map(row => row[key] - row[3])
    const wins = gains.filter(d => d > 0)
    return {
      reversals: wins.length,
      ties: gains.filter(d => !d).length,
      winningMargin: span(wins),
      normalLead: stats(gains.map(d => -d))
    }
  }
  return { count: rows.length, same: stats(rows.map(r => r[3])), held: failures(4), idle: failures(5), rows }
}
function opening(course) {
  const { game, fly, tape, demo } = course
  const end = game
    ? game.loom({ input: tape([]), prior: demo, demo: true }, false).patterns[0].end
    : M.course()[0].tick
  const hit = [],
    together = [],
    gold = [],
    perfect = []
  for (let t = 1; t <= end; t++) {
    const f = fly(tape([0, t]), demo)[end]
    if (f.hits) hit.push(t)
    if (f.knots) together.push(t)
    if (f.solo) gold.push(t)
    if (f.perfect) perfect.push(t)
  }
  const window = xs => ({ ticks: xs.length, range: span(xs) })
  return {
    firstGateEnd: end,
    hit: window(hit),
    solo: window(gold),
    duo: window(together),
    perfect: window(perfect)
  }
}
function skill(course) {
  const { game, demo, fly } = course
  const outcome = input => {
    const frames = fly(input, demo)
    const f = frames.at(-1)
    return {
      solo: f.solo,
      duo: f.relay,
      total: total(f),
      knots: f.knots,
      best: f.best,
      firstFold: frames.find(f => f.knots > 0)?.tick ?? null,
      perfect: game === C2 ? C2.rescueList(f.perfect) : undefined
    }
  }
  if (!game)
    return {
      center: outcome(M.capture(M.makePilot(false), M.wake(M.trail(demo)))),
      chase: outcome(M.capture(M.makePilot(true), M.wake(M.trail(demo))))
    }
  const l = game.loom({ input: game.pilot(0.45), prior: demo, demo: true })
  const holds = game.loom({ input: game.tape([0]), prior: demo, demo: true })
  const fixedMargins = pairs
    .map(({ margin, delay }) => ({ margin, delay, ...outcome(game.pilot(margin, delay)) }))
    .sort((a, b) => b.total - a.total)
  const beats = l.patterns.map(g => {
    const ready = holds.frames.slice(g.start + 1, g.end).filter(f => f.ready)
    const mirror =
      game === C2 ? ready.filter(f => C2.harmonyBonus(holds, g, f) === C2.PERFECT_BONUS).length : undefined
    return { ready: ready.length, mirror }
  })
  const sum = xs => xs.reduce((s, n) => s + n, 0)
  return {
    beats,
    gateGapTicks: sum(l.patterns.slice(1).map((g, i) => g.start - l.patterns[i].end)),
    settledGapTicks: sum(l.patterns.slice(1).map((g, i) => g.start - l.stitches[i].tick)),
    firstGoldTarget: l.patterns[0].gold[0].tick,
    wide: outcome(game.pilot(0.055)),
    center: outcome(game.pilot(0.45)),
    mirror: outcome(demo),
    bestFixedMargin: fixedMargins[0]
  }
}

function saveStreak() {
  const input = C2.pilot(0.18),
    intact = C2.pilot(0.35)
  const broken = C2.pilot(0.35)
  broken.edges.splice(4, 2)
  const early = C2.pilot(0.18)
  early.edges[5] = C2.pilot(0.6).edges[5]
  const flight = (input, prior) => C2.loom({ input, prior, demo: false })
  const complete = flight(input, intact),
    saved = flight(input, broken),
    missed = flight(early, broken)
  const duo = l => l.frames.at(-1).relay
  const direct = saved.stitches[2].relay
  const later = duo(saved) - duo(missed) - direct
  assert.ok(saved.stitches[2].clutch && !missed.stitches[2].rescue)
  assert.ok(duo(complete) > duo(saved) && later > direct)
  return { intact: duo(complete), saved: duo(saved), missed: duo(missed), direct, later }
}

const result = {
  revisions,
  hz: M.HZ,
  seconds: M.DURATION,
  pairFields: ['margin', 'delay', 'solo', 'sameDuo', 'heldDuo', 'idleDuo']
}
for (const [name, course] of Object.entries(courses)) {
  const data = (result[name] = {
    opening: opening(course),
    skill: skill(course),
    pairs: fairness(course),
    fixed: mechanical(course, grid),
    extra: mechanical(course, extra),
    zero: mechanical(course, [[], [0]])
  })
  console.log(name, data.pairs.held.reversals, data.pairs.idle.reversals, data.fixed)
}
assert.deepEqual(result.c.pairs.held.winningMargin, [1440, 6940])
assert.equal(result.c.pairs.held.reversals, 43)
assert.equal(result.c.pairs.idle.reversals, 45)
for (const x of ['held', 'idle']) {
  const test = result.c2.pairs[x]
  assert.equal(test.reversals + test.ties, 0)
  assert.ok(test.normalLead.range[0] > 0)
}
for (const set of [result.c2.fixed, result.c2.extra, result.c2.zero]) {
  assert.equal(set.soloEntries + set.duoEntries, 0)
  assert.ok(set.maxTotal < result.c2.skill.mirror.total * 0.3)
}
assert.equal(result.c2.zero.maxTotal, 0)
assert.ok(result.c2.skill.mirror.total > result.c2.skill.wide.total)
assert.ok(result.c2.skill.mirror.total > result.c2.skill.bestFixedMargin.total)
result.c2.streak = saveStreak()
assert.equal(result.c2.fixed.runs + result.c2.extra.runs, 810)
const schedule = C2.loom({ input: C2.demoWing(), prior: C2.demoWing(), demo: true }).patterns
const gaps = schedule.slice(1).map((g, i) => g.start - schedule[i].end)
assert.deepEqual(gaps, [50, 47, 51, 49, 46, 48, 42, 41])
const totalTicks = gaps.reduce((a, b) => a + b, 0)
assert.equal(totalTicks, 374)
assert.equal(HZ, 120)
result.c2.fixedGaps = { ticks: gaps, totalTicks, seconds: +(totalTicks / HZ).toFixed(2) }
const path = process.argv.includes('--capture') ? 'docs/evidence' : '.tmp'
mkdirSync(path, { recursive: true })
writeFileSync(
  path + '/C2-model.json',
  JSON.stringify(result, (k, v) => (k === 'rows' ? v.map(row => row.join(',')) : v), 2) + '\n'
)
