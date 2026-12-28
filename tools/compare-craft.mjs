// A production build of the M5 tag and the local production build consume the
// same input at 120 Hz. Measure actual compositor timestamps in a separate pass
// from screenshots and the fixed-rate, 48 kHz Web Audio render.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { unzipSync } from 'fflate'
import { PNG } from 'pngjs'
import { build } from 'vite'
import { stage, open } from './stage.mjs'
import { filmClock } from './film-clock.mjs'
import { loudness } from './media-runtime.mjs'
import { hash } from './distribution.mjs'
import { pairedFrames } from './paired-frames.mjs'
import { SLOT } from '../src/archive.ts'
import { END } from '../src/physics.ts'
import { fraction, harmonyBonus, loom, PERFECT_BONUS } from '../src/stitch.ts'
import { demo, resultOf, takes } from './wing-runs.mjs'

const tag = 'm5-skyloom-other-wing-final'
const commit = 'e8ad689702469b81bce30e3f4409beb9fe67083d'
const dir = resolve('.tmp/m6/compare')
const root = join(dir, 'tag')
const viewport = { width: 1440, height: 900 }
const input = takes[2]
const expected = loom({ input, prior: demo, demo: true })
const git = (...args) => execFileSync('git', args, { windowsHide: true, maxBuffer: 8e6 })
assert.equal(
  git('rev-parse', tag + '^{commit}')
    .toString()
    .trim(),
  commit
)
const files = unzipSync(
  git('archive', '--format=zip', commit, '--', 'src', 'public', 'package.json', 'index.html')
)
for (const [key, bytes] of Object.entries(files)) {
  if (key.endsWith('/')) continue
  assert.ok(!key.includes('..') && /^[\w./-]+$/.test(key))
  const path = join(root, key)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, bytes)
  if (/^src\/(stitch|control|physics|board|archive)\.ts$/.test(key))
    assert.equal(hash(readFileSync(key)), hash(bytes), key)
}
await build({ root, base: './', configFile: false, envFile: false, logLevel: 'silent' })
const before = process.argv.includes('--before')
const raced = process.argv.includes('--pace')
const target = before ? ['M5'] : ['M5', 'M6']
const summary = { tag, commit, viewport, dpr: 1, edges: input.edges, runs: [] }
const round = n => +n.toFixed(3)
const save = (path, data) => writeFileSync(join(dir, path), JSON.stringify(data, null, 2) + '\n')

// Only the app's simulation step is fixed. The browser's clock advances
// naturally, including any missed presentation opportunities.
function metronome(edges) {
  const raf = requestAnimationFrame
  const clock = performance.now.bind(performance)
  let tick = 0,
    next = 0,
    active = false
  const frames = [],
    costs = []
  window.go = () => {
    active = true
  }
  performance.now = () => 1000 + tick * (1000 / 120 + 0.000005)
  window.requestAnimationFrame = paint =>
    raf(time => {
      if (!active) return paint(performance.now())
      frames.push(time)
      if (tick === 4320) {
        window.measurement = { times: frames.slice(1).map((t, i) => t - frames[i]), costs }
        return
      }
      if (edges[next] === tick) {
        const type = next++ % 2 === 0 ? 'keydown' : 'keyup'
        document.dispatchEvent(
          new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true, cancelable: true })
        )
      }
      tick += 2
      const start = clock()
      paint(performance.now())
      costs.push(clock() - start)
    })
}
async function pace(page, url, errors, id) {
  await page.addInitScript(metronome, input.edges)
  await open(page, url, errors)
  await page.waitForTimeout(650)
  for (let i = 0; i < 2; i++) await page.click('#sound')
  await page.evaluate(() => window.go())
  await page.waitForFunction(() => !!window.measurement, undefined, { polling: 250, timeout: 130000 })
  const sample = await page.evaluate(() => window.measurement)
  save(id + '-times.json', sample)
  const { times, costs } = sample
  assert.equal(times.length, END / 2)
  assert.equal(costs.length, times.length)
  const secs = times.reduce((a, b) => a + b) / 1000
  const p95 = arr => round(arr.toSorted((a, b) => a - b)[Math.floor(arr.length * 0.95)])
  return {
    frames: times.length,
    seconds: round(secs),
    fps: round(times.length / secs),
    p95ms: p95(times),
    over50: times.filter(t => t > 50).length,
    p95DrawMs: p95(costs),
    p95FinaleMs: p95(costs.slice(1500)),
    p95FlockMs: p95(costs.slice(2050))
  }
}
function compareCues() {
  const { width: w, height: h } = viewport
  const fieldWidth = Math.min(w * 0.393, h * 0.57)
  const checks = []
  for (const tick of [186, 3090, 3200, 3500, 3908]) {
    const [a, b] = ['M5', 'M6'].map(v => PNG.sync.read(readFileSync(join(dir, v + '-' + tick + '.png'))).data)
    const f = expected.frames[tick],
      g = expected.patterns[f.gates]
    const y = n => h * (0.192 + 0.578 * fraction(g, n))
    const region = (kind, x, cy, rx, ry) => {
      let sum = 0,
        peak = 0,
        count = 0
      for (let j = Math.round(cy - ry); j <= cy + ry; j++)
        for (let k = Math.round(x - rx); k <= x + rx; k++) {
          const i = (j * w + k) * 4
          for (let channel = 0; channel < 3; channel++) {
            const d = Math.abs(a[i + channel] - b[i + channel])
            sum += d
            peak = Math.max(peak, d)
            count++
          }
        }
      const mean = round(sum / count)
      checks.push({ tick, kind, mean, peak })
      // Allow subpixel rasterization noise. A trail, glow or displaced
      // cue trips either the local peak or the patch mean.
      assert.ok(peak < 32 && mean < 1, JSON.stringify(checks.at(-1)))
    }
    for (const star of [...g.gold, g.link])
      region(star === g.link ? 'blue' : 'gold', w / 2 + fieldWidth * star.x, y(star.tick), 19, 19)
    if (f.inZone && harmonyBonus(expected, g, f) === PERFECT_BONUS)
      region('beam', w / 2, y(g.tip), Math.round(fieldWidth * expected.ghost[g.tip]), 4)
  }
  assert.ok(checks.some(r => r.kind === 'beam'))
  return checks
}
async function sample(page, url, errors, id) {
  const pcm = []
  await page.exposeFunction('receivePCM', block => pcm.push(Buffer.from(block, 'base64')))
  await page.addInitScript(() => {
    let seed = 23
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  })
  await page.addInitScript(filmClock, { fps: 60, seconds: 38, cursor: false })
  await open(page, url, errors)
  const shots = [
    186, 312, 316, 342, 354, 380, 404, 3090, 3200, 3338, 3500, 3908, 4066, 4140, 4170, 4210, 4260, 4320
  ]
  const images = {}
  for (const tick of Array.from(new Set([...input.edges, ...shots])).sort((a, b) => a - b)) {
    await page.evaluate(t => window.sampleTo(t), tick / 2)
    const edge = input.edges.indexOf(tick)
    if (edge !== -1) await page.keyboard[edge % 2 ? 'up' : 'down']('Space')
    if (shots.includes(tick)) {
      assert.equal(+(await page.getAttribute('#view', 'data-tick')), tick)
      const bytes = await page.screenshot({ path: join(dir, id + '-' + tick + '.png') })
      images[tick] = hash(bytes)
    }
  }
  await page.evaluate(() => window.finishAudio())
  const data = Buffer.concat(pcm)
  const mono = new Float32Array(data.buffer, data.byteOffset, data.length / 4)
  const stereo = new Float32Array(36 * 48000 * 2)
  let clipped = 0,
    peak = 0
  for (let i = 0; i < stereo.length / 2; i++) {
    const v = mono[i]
    if (!Number.isFinite(v) || Math.abs(v) >= 1) clipped++
    peak = Math.max(peak, Math.abs(v))
    stereo[2 * i] = stereo[2 * i + 1] = v
  }
  const raw = join(dir, id + '.f32')
  writeFileSync(raw, Buffer.from(stereo.buffer))
  const level = loudness(raw, true)
  assert.equal(clipped, 0)
  assert.ok(level.truePeakDb <= -1)
  return { images, sound: { ...level, peak: round(peak), clipped, samplesPerChannel: stereo.length / 2 } }
}
for (let i = 0; i < (raced && !before ? 3 : 1); i++) {
  for (const buildName of i % 2 ? target.toReversed() : target) {
    const site = buildName === 'M5' ? root : process.cwd()
    const { browser, url, close } = await stage({ root: site, port: 4641 })
    try {
      const errors = []
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'en-US' })
      const id = buildName + (raced ? '-' + i : '')
      const data = raced ? await pace(page, url, errors, id) : await sample(page, url, errors, id)
      const record = await page.evaluate(slot => JSON.parse(localStorage.getItem(slot)).runs[0], SLOT)
      assert.deepEqual(record.input.edges, input.edges)
      assert.deepEqual(resultOf(record), resultOf(expected.frames[END]))
      assert.equal(record.knots, 9)
      assert.deepEqual(errors, [])
      const row = {
        id,
        chrome: browser.version(),
        build: hash(readFileSync(join(site, 'dist/index.html'))),
        ...data,
        scores: resultOf(record),
        errors
      }
      summary.runs.push(row)
      if (buildName === 'M6' && !raced) {
        summary.cues = compareCues()
        summary.paired = pairedFrames(dir, summary)
      }
      console.log(id, data.sound ?? data, row.scores)
      save((before ? 'before-' : '') + (raced ? 'pacing' : 'samples') + '.json', summary)
    } finally {
      await close()
    }
  }
}
