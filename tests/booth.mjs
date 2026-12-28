// Two real Chrome tabs and no network after the initial load. A controlled
// clock accelerates 100 rounds. The main verification uses real pointer/touch
// input and the live run separately measures real-time pacing.
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { warmup, comeback, sweep, fly } from '../tools/runs.mjs'
import { END, demoPilot } from '../src/physics.ts'
import { demoWing, loom, pilot } from '../src/stitch.ts'
import { SLOT } from '../src/archive.ts'
import { FEED } from '../src/events.ts'
import { TRIAL_SLOT } from '../src/trials.ts'
import { baseline, revisions } from './wing-baselines.mjs'
import { readSky } from './screen.mjs'
import { watch } from '../tools/stage.mjs'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const m4 = process.argv.includes('--m4')
const root = m4 ? baseline('m4').root : process.cwd()
const slot = m4 ? 'skyloom.v1' : SLOT
const dir = resolve('.tmp', m4 ? 'booth-m4' : 'booth-c2')
mkdirSync(dir, { recursive: true })
process.env.TMP = process.env.TEMP = process.env.TMPDIR = resolve('.tmp')
const { chromium } = await import('playwright')
const { preview, build } = await import('vite')
if (m4) await build({ root, base: './', logLevel: 'error' })
const server = await preview({ root, preview: { host: '127.0.0.1', port: 4287, open: false } })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
})
const errors = [],
  snapshots = [],
  delays = []
const count = process.argv.includes('--quick') ? 4 : 100
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const booth = await ctx.newPage()
  const wall = await ctx.newPage()
  for (const p of [booth, wall]) watch(p, errors)
  wall.setDefaultTimeout(6000)
  await wall.setViewportSize({ width: 1440, height: 900 })
  await wall.addInitScript(
    feed => {
      // A spectator must be a strict reader even as scores and languages change.
      const save = Storage.prototype.setItem
      window.writes = 0
      window.gateEvents = []
      window.listen = new BroadcastChannel(feed)
      window.listen.onmessage = ({ data }) => {
        if (data?.kind === 'gate') window.gateEvents.push(data)
      }
      Storage.prototype.setItem = function (...args) {
        window.writes++
        return save.apply(this, args)
      }
    },
    m4 ? 'skyloom.live' : FEED
  )
  await booth.addInitScript(
    ({ slot, m4 }) => {
      let tick = 0,
        sequence = 0
      const jobs = new Map()
      performance.now = () => 1000 + tick * (1000 / 120 + 0.00001)
      window.requestAnimationFrame = fn => {
        jobs.set(++sequence, fn)
        return sequence
      }
      window.cancelAnimationFrame = i => jobs.delete(i)
      window.draw = delta => {
        tick += delta
        const queue = [...jobs.values()]
        jobs.clear()
        for (const job of queue) job(performance.now())
      }

      const cue = () =>
        m4
          ? !document.querySelector('#gateHint').hidden
          : !document.querySelector('#meter').hidden && !!document.querySelector('#chargeLabel').textContent
      window.round = ({ edges, end, from }) => {
        if (from === 0 && document.body.dataset.mode === 'result') {
          document.querySelector('#next').click()
          window.draw(88)
          if (
            document.body.dataset.mode !== 'handoff' ||
            document.querySelector('#view').dataset.tick !== '0'
          )
            throw Error('next flight fell')
        }
        let t = from
        const until = n => {
          while (t < n) {
            const dt = Math.min(30, n - t)
            window.draw(dt)
            t += dt
            if (t === 60 && !cue()) throw Error('missing tip')
          }
        }
        for (const [i, e] of edges.entries()) {
          if (e < from || e >= end) continue
          until(e)
          document.dispatchEvent(
            new KeyboardEvent(i % 2 ? 'keyup' : 'keydown', { code: 'Space', key: ' ', bubbles: true })
          )
        }
        until(end)
        if (end < 4320) {
          const rescue = document.querySelector('#rescue')
          return { tip: cue(), dive: !!rescue && !rescue.hidden && rescue.dataset.direction === 'dive' }
        }
        window.draw(1)
        if (document.body.dataset.mode !== 'result') throw Error('incomplete flight')
        const data = JSON.parse(localStorage.getItem(slot))
        return {
          current: data.runs[0],
          size: data.runs.length,
          entries: data.scores,
          bytes: JSON.stringify(data).length
        }
      }
    },
    { slot, m4 }
  )
  await Promise.all([booth.goto(url), wall.goto(url + '?board=live')])
  for (const p of [booth, wall]) await p.waitForSelector('[data-ready=true]')
  await booth.evaluate(() => window.draw(1))
  await booth.locator('#sound').click()
  await ctx.setOffline(true)
  assert.equal(await booth.evaluate(() => navigator.onLine), false)
  assert.ok(await wall.locator('#soloEmpty').isVisible())
  assert.ok(await wall.locator('#duoEmpty').isVisible())
  await wall.keyboard.press('Escape')
  await wall.keyboard.press('d')
  await wall.keyboard.press('Space')
  assert.ok(await wall.locator('#board').isVisible())
  assert.equal(await wall.locator('#reset').isVisible(), false)

  const totals = new Set(),
    weaves = new Set()
  let random = 909,
    prior = m4 ? demoPilot() : demoWing(),
    priorMask = 0,
    last
  const recorder = async (name, lang) => {
    const file = 'desktop-' + lang + '-' + name + '.png'
    const png = await wall.screenshot({ path: join(dir, file), animations: 'disabled' })
    assert.ok(readSky(png, [0.005, 0.14, 0.04, 0.82]).mean > 100)
    const bounds = await wall
      .locator('#board')
      .evaluate(d => [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight])
    assert.ok(Math.max(...bounds) <= 1, 'Spectator overflow ' + name + ' ' + bounds)
    snapshots.push(file)
  }
  const languages = async name => {
    for (const l of ['en', 'zh']) {
      if (l === 'zh') await booth.locator('#language').click()
      await wall.waitForFunction(lang => document.documentElement.lang.startsWith(lang), l)
      await recorder(name, l)
    }
    await booth.locator('#language').click()
    await wall.waitForFunction(() => document.documentElement.lang === 'en')
  }
  let guideChecks = 0
  const broken = pilot(0.35)
  broken.edges.splice(4, 2)
  const routes = m4 ? [warmup, comeback, sweep] : [broken, pilot(0.18), pilot(0.18)]
  const sprint = m4 ? 4030 : 3750
  let zero = 0
  for (let id = 1; id <= count; id++) {
    const edges =
      id % 10 === 0
        ? [0]
        : routes[(id - 1) % 3].edges.map(tick => {
            if (!tick || id <= 3) return tick
            random = (Math.imul(random, 1664525) + 1013904223) >>> 0
            const limit = 1 + (id % 6)
            // A late release belongs to the last valid input tick, never to the results screen.
            return Math.min(END - 1, tick + (random % (limit * 2 + 1)) - limit)
          })
    const start = performance.now()
    let from = 0
    for (const end of [87, 480, ...(id === 2 || id === 3 ? [sprint, 4210] : []), END]) {
      last = await booth.evaluate(input => window.round(input), { edges, end, from })
      from = end
      if (end < 500) {
        // A stuck M4 pilot receives a directional recovery cue instead
        // of the opening hint. Exercise the ten held flights explicitly.
        assert.ok(m4 && id % 10 === 0 && end === 480 ? last.dive : last.tip, 'cue ' + id + ' @ ' + end)
        guideChecks++
      }
      if (end === sprint) {
        await wall.waitForFunction(
          word => document.querySelector('#castGate').textContent === word,
          m4 ? 'GATE 9 / 9' : 'STITCH 9 / 9'
        )
        assert.match(
          await wall.locator('#castPair').innerText(),
          new RegExp('#00' + (id - 1) + ' × #00' + id)
        )
        if (id === 3) {
          assert.equal(await wall.locator('#castCombo').innerText(), m4 ? '×4' : '×8')
          await languages('20-sprint')
        }
      }
      if (end === 4210) {
        await wall.waitForFunction(() => document.querySelector('#cast').classList.contains('record'))
        if (id === 2) {
          assert.equal(await wall.locator('#castRelay').innerText(), m4 ? '4,800' : '11,750')
          await languages('21-record')
        }
      }
    }
    const r = last.current
    assert.equal(r.id, id)
    assert.equal(r.partner, id - 1)
    assert.deepEqual(r.prior, prior)
    assert.deepEqual(r.input.edges, edges)
    assert.equal(last.size, Math.min(id, 32))
    if (id % 10 === 0) {
      assert.equal(r.solo + r.relay, 0)
      zero++
    }
    assert.equal(last.entries.length, id - zero)
    const f = m4
      ? fly(r.input, prior)[END]
      : loom({ input: r.input, prior, priorKnots: priorMask, demo: r.demo }).frames[END]
    if (!m4) {
      assert.equal(r.priorKnots, priorMask)
      assert.deepEqual([r.mask, r.rescued, r.perfect, r.clutch], [f.joined, f.rescued, f.perfect, f.clutch])
      if (id === 2) assert.equal(r.clutch, 4)
    }
    assert.deepEqual([r.solo, r.relay, r.knots, r.hits], [f.solo, f.relay, f.knots, f.hits])
    totals.add(r.solo + r.relay)
    weaves.add(r.knots)
    prior = r.input
    priorMask = r.mask
    const pilot = '#' + String(id).padStart(3, '0')
    if (r.relay)
      await wall.waitForFunction(p => document.querySelector('#latest').textContent.includes(p), pilot)
    else await wall.waitForSelector('#latest', { state: 'hidden' })
    await wall.waitForFunction(n => window.gateEvents.length >= n, id * 9)
    const events = await wall.evaluate(() => window.gateEvents.slice(-9))
    assert.deepEqual(
      events.map(e => e.gate),
      [1, 2, 3, 4, 5, 6, 7, 8, 9]
    )
    assert.ok(events.every(e => e.id === id && e.partner === id - 1))
    assert.equal(events[8].knots, r.knots)
    assert.equal(events[8].relay, r.relay)
    delays.push(Math.round(performance.now() - start))
    if (id % 10 === 0) console.log('handoffs', id, 'kept', last.size, 'daily', last.entries.length)
  }

  await booth.evaluate(() => {
    for (let i = 0; i < 28; i++) window.draw(30)
  })
  await wall.waitForFunction(() => !document.body.classList.contains('racing'))
  for (const key of ['solo', 'relay']) {
    const rows = await wall.locator((key === 'solo' ? '#soloRows' : '#duoRows') + ' tr').allTextContents()
    const best = last.entries
      .filter(s => s[key] > 0)
      .toSorted((a, b) => b[key] - a[key] || a.id - b.id)
      .slice(0, 10)
    assert.equal(rows.length, best.length)
    for (const [i, entry] of best.entries()) {
      assert.ok(rows[i].includes('#' + String(entry.id).padStart(3, '0')))
      assert.ok(rows[i].endsWith(entry[key].toLocaleString('en-US')))
    }
  }
  await languages('22-live-board')
  await booth.keyboard.press('Control+Alt+o')
  const reset = booth.locator('#reset')
  await reset.click()
  assert.equal(await wall.locator('#soloRows tr').count(), Math.min(count, 10))
  await reset.focus()
  await booth.keyboard.down('Space')
  await wall.waitForSelector('#soloEmpty', { state: 'visible' })
  await booth.keyboard.up('Space')
  assert.equal(await wall.locator('#duoRows tr').count(), 0)
  assert.equal(await wall.locator('#latest').isVisible(), false)
  const stored = await wall.evaluate(
    slot => ({
      runs: JSON.parse(localStorage.getItem(slot)).runs.length,
      writes: window.writes,
      gates: window.gateEvents.length
    }),
    slot
  )
  assert.deepEqual(stored, { runs: Math.min(32, count), writes: 0, gates: count * 9 })
  assert.deepEqual(errors, [])
  if (!m4) {
    const stats = await booth.evaluate(k => JSON.parse(localStorage.getItem(k)), TRIAL_SLOT)
    assert.deepEqual([stats.plays, stats.finished, stats.restarts], [count, count, 0])
    assert.equal(
      stats.solo,
      last.entries.reduce((sum, f) => sum + f.solo, 0)
    )
    assert.equal(
      stats.duo,
      last.entries.reduce((sum, f) => sum + f.relay, 0)
    )
  }
  const result = {
    course: m4 ? revisions.m4 : 'C2',
    zero,
    entries: last.entries.length,
    chrome: browser.version(),
    offline: true,
    flights: count,
    guideChecks,
    gateEvents: stored.gates,
    distinctTotals: totals.size,
    knotRange: [Math.min(...weaves), Math.max(...weaves)],
    secondsOfSimulation: 36 * count,
    retained: last.size,
    top: Math.min(last.entries.length, 10),
    chars: last.bytes,
    spectatorWrites: stored.writes,
    resetPreserved: stored.runs,
    errors,
    snapshots
  }
  writeFileSync(join(dir, 'booth.json'), JSON.stringify({ ...result, wallMsPerRound: delays }, null, 2))
  if (process.argv.includes('--capture')) {
    assert.equal(count, 100)
    const target = resolve('docs/evidence')
    mkdirSync(target, { recursive: true })
    copyFileSync(join(dir, 'booth.json'), join(target, m4 ? 'C2-booth-m4.json' : 'C2-booth.json'))
  }
  console.log(JSON.stringify(result))
} finally {
  await browser.close()
  await server.close()
}
