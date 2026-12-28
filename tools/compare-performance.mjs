// Historical M2 vs M3 work test. Both sites come from the tagged Git objects.
// Chrome's compositor and requestAnimationFrame use a real clock. Each callback gets two
// simulation ticks, so each release draws 2160 frames and all nine knots on its own course.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { readSky } from '../tests/screen.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const temp = resolve('.tmp')
const out = resolve('.tmp', 'benchmark3')
mkdirSync(out, { recursive: true })
process.env.TMP = process.env.TEMP = process.env.TMPDIR = temp
const { build, preview } = await import('vite')
const { chromium } = await import('playwright')
const executablePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const tag = 'm2-skyloom'
const baseline = '84c49049054694b72a7dccaefd20d20242a97963'
const comparison = '0f2eb2ca09ec2b3cd6824df5389a22657c04ba98'
const git = (...args) => execFileSync('git', args, { windowsHide: true })
async function taggedSite(name, commit) {
  assert.equal(git('rev-parse', name).toString().trim(), commit)
  const codeDir = join(out, commit)
  for (const file of git(
    'ls-tree',
    '-r',
    '--name-only',
    commit,
    '--',
    'src',
    'index.html',
    'public',
    'package.json'
  )
    .toString()
    .trim()
    .split('\n')) {
    const dest = resolve(codeDir, file)
    assert.ok(dest.startsWith(codeDir + '\\') || dest.startsWith(codeDir + '/'))
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, git('show', commit + ':' + file))
  }
  await build({ root: codeDir, base: './', logLevel: 'silent', configFile: false })
  return codeDir
}
const m2Root = await taggedSite(tag, baseline)
const m3Root = await taggedSite('m3-skyloom-relay-overhaul', comparison)
const oldCore = await import(pathToFileURL(join(m2Root, 'src/physics.ts')).href)
const currentCore = await import(pathToFileURL(join(m3Root, 'src/physics.ts')).href)
const { END } = oldCore
assert.equal(currentCore.END, END)
assert.equal(currentCore.HZ, oldCore.HZ)
const old = await preview({ root: m2Root, preview: { host: '127.0.0.1', port: 4251 } })
const current = await preview({ root: m3Root, preview: { host: '127.0.0.1', port: 4252 } })

const shared = process.argv.includes('--same-input')
const quick = process.argv.includes('--quick')
const adapters = process.argv.includes('--cpu')
  ? [true]
  : process.argv.includes('--gpu')
    ? [false]
    : [true, false]
const unrestricted = process.argv.includes('--uncapped')
const oldTape = oldCore.capture(oldCore.makePilot(true), oldCore.trail(oldCore.demoPilot()))
const newWind = currentCore.wake(currentCore.trail(currentCore.demoPilot()))
const newTape = currentCore.capture(currentCore.makePilot(true), newWind)
for (const tape of [oldTape, newTape]) assert.ok(tape.edges.every(t => t % 2 === 0))
const history = []
const errs = []
function metronome(tape) {
  const real = requestAnimationFrame
  let virtual = 1000,
    step = 0,
    edge = 0,
    frames = []
  let run = false
  performance.now = () => virtual
  window.measure = () => {
    run = true
  }
  window.requestAnimationFrame = cb =>
    real(realTime => {
      if (!run) {
        cb(virtual)
        return
      }
      frames.push(realTime)
      if (tape.edges[edge] === step) {
        const type = edge % 2 ? 'keyup' : 'keydown'
        document.dispatchEvent(
          new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true, cancelable: true })
        )
        edge++
      }
      if (step < 4320) {
        step += 2
        virtual = 1000 + ((step + 0.0001) * 1000) / 120
        cb(virtual)
      } else {
        window.intervals = frames.slice(1).map((t, i) => t - frames[i])
        run = false
      }
    })
}
function summary(a) {
  const sum = a.reduce((x, y) => x + y, 0)
  const sorted = a.toSorted((x, y) => x - y)
  return {
    frames: a.length,
    seconds: +(sum / 1000).toFixed(3),
    fps: +((1000 * a.length) / sum).toFixed(2),
    p95: +sorted[Math.floor(a.length * 0.95)].toFixed(2),
    slow50: a.filter(v => v > 50).length
  }
}
async function trial(name, i, soft) {
  const core = name === 'M2' ? oldCore : currentCore
  const tape = shared || name === 'M2' ? oldTape : newTape
  const expected = core.replay(
    { seed: tape.seed, edges: tape.edges, params: core.STANDARD },
    name === 'M2' ? oldCore.trail(oldCore.demoPilot()) : newWind
  )[END]
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      ...(soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
      ...(unrestricted ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])
    ]
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    page.on('pageerror', e => errs.push(e.message))
    page.on('console', m => {
      if (m.type() === 'error') errs.push(m.text())
    })
    await page.addInitScript(metronome, tape)
    await page.goto((name === 'M2' ? old : current).resolvedUrls.local[0])
    await page.waitForSelector('[data-ready=true]')
    await page.waitForTimeout(800)
    const renderer = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    })
    if (soft) assert.match(renderer, /swiftshader/i)
    const before = readSky(await page.screenshot())
    assert.ok(before.mean > 100 && before.sky > 30)
    await page.locator('#sound').click()
    await page.locator('#sound').click()
    await page.evaluate(() => window.measure())
    await page.waitForFunction(() => window.intervals?.length > 0, undefined, {
      timeout: 150000,
      polling: 200
    })
    const { a, record, size } = await page.evaluate(() => ({
      a: window.intervals,
      record: JSON.parse(localStorage.getItem('skyloom.v1')).runs[0],
      size: [document.querySelector('#view').width, document.querySelector('#view').height]
    }))
    assert.deepEqual(size, [1440, 900])
    assert.equal(a.length, END / 2)
    assert.deepEqual(record.input.edges, tape.edges)
    assert.deepEqual(
      [record.hits, record.knots, record.solo, record.relay],
      [expected.hits, expected.knots, expected.solo, expected.relay]
    )
    assert.deepEqual(errs, [])
    const data = {
      name,
      i,
      soft,
      renderer,
      inputs: tape.edges.length,
      hits: expected.hits,
      knots: expected.knots,
      chrome: browser.version(),
      ...summary(a)
    }
    console.log(JSON.stringify(data))
    writeFileSync(
      join(out, name + '-' + soft + '-' + i + '.json'),
      JSON.stringify({ ...data, size, renderer, record, a })
    )
    history.push(data)
  } finally {
    await browser.close()
  }
}
try {
  const repeats = quick ? 1 : 3
  const summary = []
  for (const soft of adapters) {
    for (let i = 0; i < repeats; i++)
      for (const name of i % 2 ? ['M3', 'M2'] : ['M2', 'M3']) await trial(name, i + 1, soft)
    const values = (name, key) =>
      history
        .filter(d => d.soft === soft && d.name === name)
        .map(d => d[key])
        .sort((a, b) => a - b)
    const mid = (name, key) => values(name, key)[Math.floor(repeats / 2)]
    const m2 = mid('M2', 'fps'),
      m3 = mid('M3', 'fps')
    summary.push({
      soft,
      m2,
      m3,
      gain: +((m3 / m2 - 1) * 100).toFixed(2),
      p95: [mid('M2', 'p95'), mid('M3', 'p95')],
      over50: ['M2', 'M3'].map(name => values(name, 'slow50').reduce((s, t) => s + t, 0))
    })
  }
  const tag = [
    quick ? 'quick' : 'series',
    shared ? 'same' : 'course',
    unrestricted ? 'uncapped' : 'normal'
  ].join('-')
  writeFileSync(
    join(out, tag + '.json'),
    JSON.stringify({ baseline, comparison, history, summary, shared, unrestricted }, null, 2)
  )
  console.log('Median values', JSON.stringify(summary))
} finally {
  await old.close()
  await current.close()
}
