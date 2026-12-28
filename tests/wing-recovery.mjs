// Installed Chrome, deterministic presentation clock. No writes of valid
// scores or flights. The only injected storage is corrupt or unavailable.
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { preview, build } from 'vite'
import { baseline } from './wing-baselines.mjs'
import { SLOT } from '../src/archive.ts'
import { TRIAL_SLOT } from '../src/trials.ts'
import { demoWing, loom, pilot, HITSTOP } from '../src/stitch.ts'
import { cycles } from './wing-inputs.ts'
import { challengeCode, receipt } from '../src/ticket.ts'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { readSky } from './screen.mjs'

const folder = resolve('.tmp/c2-recovery')
mkdirSync(folder, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = folder
const { chromium } = await import('playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
})
const errors = []
const report = { chrome: browser.version(), errors }
const desktop = { width: 1440, height: 900 },
  mobile = { width: 390, height: 844 }

function manualClock() {
  let now = 1000,
    seq = 0
  const jobs = new Map()
  performance.now = () => now
  window.requestAnimationFrame = fn => {
    jobs.set(++seq, fn)
    return seq
  }
  window.cancelAnimationFrame = id => jobs.delete(id)
  window.advance = ticks => {
    while (ticks > 0) {
      const n = Math.min(ticks, 30)
      now += n * (1000 / 120 + 0.00001)
      const queue = [...jobs.values()]
      jobs.clear()
      for (const fn of queue) fn(now)
      ticks -= n
    }
    return Number(document.querySelector('#view').dataset.tick)
  }
}
// Observe the real Web Audio graph. All intercepted calls still reach Chrome.
function listen() {
  const sound = (window.notes = { pitch: [], pings: [], bends: [], paper: 0 })
  const osc = AudioContext.prototype.createOscillator
  AudioContext.prototype.createOscillator = function () {
    const node = osc.call(this)
    const freq = node.frequency
    for (const [method, series] of [
      ['setTargetAtTime', 'pitch'],
      ['setValueAtTime', 'pings'],
      ['exponentialRampToValueAtTime', 'bends']
    ]) {
      const schedule = freq[method]
      freq[method] = function (...args) {
        sound[series].push(args[0])
        return schedule.apply(this, args)
      }
    }
    return node
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (!this.loop) sound.paper++
    return start.apply(this, args)
  }
}

function watch(p) {
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  p.on('requestfailed', r => errors.push(r.failure()?.errorText))
  p.on('response', r => {
    if (r.status() >= 400) errors.push(String(r.status()))
  })
  p.setDefaultTimeout(9000)
}
const step = (p, ticks) => p.evaluate(t => window.advance(t), ticks)
const at = async (p, tick) => {
  const current = await p.evaluate(() => Number(document.querySelector('#view').dataset.tick ?? 0))
  assert.ok(tick >= current)
  assert.equal(await step(p, tick - current), tick)
}
const store = (p, key) => p.evaluate(k => JSON.parse(localStorage.getItem(k)), key)
const ui = (p, id) => p.locator('#' + id).innerText()
const image = async (p, name) => {
  const bytes = await p.screenshot({ path: resolve(folder, name + '.png') })
  assert.ok(readSky(bytes).contrast > 70)
}
const ready = async (p, url) => {
  await p.goto(url)
  await p.waitForSelector('body[data-ready=true]')
  await step(p, 1)
}
async function player(url, size = desktop, init = listen) {
  const p = await browser.newPage({ viewport: size, hasTouch: true })
  watch(p)
  await p.addInitScript(manualClock)
  if (init) await p.addInitScript(init)
  await ready(p, url)
  return p
}
async function checkLayout(p) {
  const issues = await p.evaluate(() => {
    const errors = []
    const elements = [
      'scores',
      'leg',
      'progress',
      'callout',
      'meter',
      'windSource',
      'chain',
      'sound',
      'language',
      'restart'
    ].flatMap(id => {
      const el = document.getElementById(id),
        b = el.getBoundingClientRect()
      if (!b.width || !b.height) return []
      // The callout's radial shadow intentionally extends past the box.
      // Check the glyph containers, not the pseudo-element's scroll area.
      const content = id === 'callout' ? [...el.children] : [el]
      if (
        b.left < 0 ||
        b.right > innerWidth + 1 ||
        b.top < 0 ||
        b.bottom > innerHeight + 1 ||
        content.some(node => node.scrollWidth > node.clientWidth + 2)
      )
        errors.push(id + ' clipped ' + [b.left, b.right, el.clientWidth, el.scrollWidth].join('/'))
      return [[id, b]]
    })
    for (let i = 0; i < elements.length; i++) {
      const [key, a] = elements[i]
      for (const [other, b] of elements.slice(i + 1)) {
        if (
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3 &&
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3
        )
          errors.push(key + ' overlaps ' + other)
      }
    }
    return errors
  })
  assert.deepEqual(issues, [], JSON.stringify(p.viewportSize()) + ' ' + issues.join(','))
}

async function feedback(url, m4) {
  const result = []
  for (const release of [60, null]) {
    const p = await player(url, mobile)
    await p.locator('#language').click()
    await p.keyboard.down('Space')
    if (release) {
      await at(p, release)
      await p.keyboard.up('Space')
    }
    const tick = m4 ? (release ? 420 : 220) : release ? 61 : 246
    await at(p, tick)
    const text = await ui(p, m4 ? (release ? 'impact' : 'steer') : 'chargeLabel')
    if (m4) assert.match(text, release ? /低|高|过门|错过|漏|偏|偏离/ : /松开下滑/)
    else assert.match(text, release ? /收早了/ : /贪远了/)
    await at(p, m4 ? 435 : 396)
    const impact = await ui(p, 'impact')
    if (!m4) {
      await checkLayout(p)
      assert.match(impact, release ? /收早了/ : /贪远了/)
      assert.deepEqual(await p.evaluate(() => window.notes.bends), [145])
    }
    result.push({ release, tick, text, impact, detail: await ui(p, 'bonus') })
    await p.close()
  }
  return result
}
async function flight(url) {
  const p = await player(url)
  const q = demoWing(),
    model = loom({ input: q, prior: q, demo: true })
  await p.locator('#language').click()
  await p.keyboard.down('Space')
  await at(p, 60)
  const pitch0 = await p.evaluate(() => window.notes.pitch.at(-1))
  await at(p, 100)
  assert.ok(await p.evaluate(() => window.notes.pings.includes(880)))
  await at(p, 142)
  assert.equal(await p.locator('#meter').getAttribute('class'), 'ready')
  await at(p, 186)
  const pitch1 = await p.evaluate(() => window.notes.pitch.at(-1))
  assert.ok(pitch1 > pitch0)
  assert.match(await ui(p, 'chargeLabel'), /松手共振/)
  await checkLayout(p)
  await image(p, 'aligned')
  await p.keyboard.up('Space')
  const hit = model.stitches[0].tick
  await at(p, hit - 1)
  const before = await p.evaluate(() => window.notes)
  assert.ok(before.pings.includes(987.77))
  assert.equal(await ui(p, 'relay'), '0')
  await at(p, hit)
  assert.match(await ui(p, 'impact'), /完美对称共振/)
  assert.equal(await ui(p, 'relay'), String(model.stitches[0].relay))
  const after = await p.evaluate(() => window.notes)
  assert.equal(after.paper - before.paper, 2)
  const clip = async () => p.screenshot({ clip: { x: 216, y: 230, width: 1008, height: 460 } })
  const frozen = await clip()
  assert.ok(readSky(frozen).contrast > 90)
  for (let j = 1; j < HITSTOP; j++) {
    await at(p, hit + j)
    assert.ok(frozen.equals(await clip()), 'motion during hitstop ' + j)
  }
  await at(p, hit + HITSTOP)
  assert.ok(!frozen.equals(await clip()))
  report.feedback = {
    hit,
    frozenTicks: HITSTOP,
    pitchHz: [Math.round(pitch0), Math.round(pitch1)],
    goldNotes: [880, 987.77],
    paperBursts: after.paper - before.paper
  }
  await at(p, hit + 45)
  await image(p, 'symmetry')
  await checkLayout(p)
  for (const [i, t] of q.edges.entries()) {
    if (i < 2) continue
    await at(p, t)
    await p.keyboard[i % 2 ? 'up' : 'down']('Space')
  }
  await at(p, 4320)
  await step(p, 1)
  const book = await store(p, SLOT),
    r = book.runs[0]
  assert.deepEqual(r.input.edges, q.edges)
  assert.equal(r.perfect, 511)
  assert.equal(r.relay, model.frames.at(-1).relay)
  const qr = await p.locator('#code').evaluate(el => el.toDataURL())
  const png = PNG.sync.read(Buffer.from(qr.split(',')[1], 'base64'))
  assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data, receipt(r))
  const stats = await store(p, TRIAL_SLOT)
  assert.deepEqual([stats.plays, stats.finished, stats.perfect, stats.firstTick], [1, 1, 9, hit])
  await p.locator('#retry').click()
  assert.match(await ui(p, 'partners'), /示范/)
  await p.keyboard.down('Space')
  await at(p, 60)
  await p.keyboard.up('Space')
  await at(p, 410)
  await p.keyboard.press('r')
  await p.keyboard.down('Space')
  await at(p, 260)
  await p.keyboard.up('Space')
  await at(p, 400)
  const retries = await store(p, TRIAL_SLOT)
  assert.deepEqual(
    [retries.plays, retries.restarts, retries.finished, retries.early, retries.late],
    [3, 2, 1, 1, 1]
  )
  await p.keyboard.press('Control+Alt+d')
  await p.locator('#trials summary').click()
  await p.locator('#scrub').evaluate(el => {
    el.value = '357'
    el.dispatchEvent(new Event('input'))
  })
  await step(p, 1)
  assert.match(await ui(p, 'trialRows'), /66.7%/)
  await image(p, 'local-stats')
  await p.locator('#play').click()
  await step(p, 130)
  assert.deepEqual(await store(p, TRIAL_SLOT), retries)
  await p.locator('#clearTrials').click()
  assert.ok(Object.values(await store(p, TRIAL_SLOT)).every(v => v === 0))
  assert.deepEqual(await store(p, SLOT), book)
  await p.keyboard.press('Escape')
  await at(p, 4320)
  assert.equal((await store(p, TRIAL_SLOT)).plays, 0)
  await ready(p, url + '?link=1#relay=' + challengeCode(r))
  assert.match(await ui(p, 'pitch'), /17,280/)
  assert.equal((await store(p, SLOT)).runs.length, 2)
  assert.equal((await store(p, TRIAL_SLOT)).plays, 0)
  report.trials = {
    starts: retries.plays,
    finishes: retries.finished,
    retries: retries.restarts,
    early: retries.early,
    late: retries.late,
    clearPreservesArchive: true,
    qrVerified: true
  }
  await p.close()
}

async function interrupted(url) {
  const p = await player(url, mobile)
  const client = await p.context().newCDPSession(p)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 192, y: 380 }] })
  await at(p, 60)
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await at(p, 63)
  assert.match(await ui(p, 'chargeLabel'), /Too early/)
  await p.keyboard.down('Space')
  await at(p, 108)
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('blur'))
  })
  assert.equal(await step(p, 600), 108)
  await p.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await p.keyboard.up('Space')
  await at(p, 110)
  await p.keyboard.press('Control+Alt+o')
  assert.equal(await step(p, 240), 110)
  await p.keyboard.press('Escape')
  await at(p, 4320)
  const book = await store(p, SLOT)
  assert.deepEqual(book.runs[0].input.edges, [0, 60, 63, 108])
  const stats = await store(p, TRIAL_SLOT)
  await ready(p, url)
  assert.deepEqual(await store(p, SLOT), book)
  assert.deepEqual(await store(p, TRIAL_SLOT), stats)
  await step(p, 1900)
  assert.equal(await p.locator('body').getAttribute('data-mode'), 'auto')
  await step(p, 4320)
  assert.deepEqual(await store(p, TRIAL_SLOT), stats)
  assert.deepEqual(await store(p, SLOT), book)
  report.interruption = {
    touchCancel: true,
    hiddenTicks: 600,
    modalTicks: 240,
    reload: true,
    attractWrites: 0
  }
  await p.close()
}
async function damaged(url) {
  const p = await player(url, desktop, null)
  await p.evaluate(
    ([slot, trials]) => {
      localStorage.setItem(slot, '{bad')
      localStorage.setItem(trials, '[]')
    },
    [SLOT, TRIAL_SLOT]
  )
  await ready(p, url + '?link=1#relay=invalid')
  assert.match(await ui(p, 'pilot'), /Demo/)
  await p.keyboard.down('Space')
  await at(p, 4320)
  await p.keyboard.up('Space')
  const b = await store(p, SLOT)
  assert.deepEqual([b.serial, b.scores.length, (await store(p, TRIAL_SLOT)).late], [1, 0, 9])
  await p.close()
  const limited = await player(url, desktop, () => {
    window.BroadcastChannel = undefined
    window.AudioContext = undefined
    Storage.prototype.setItem = () => {
      throw new DOMException('Test quota', 'QuotaExceededError')
    }
  })
  await limited.keyboard.down('Space')
  await at(limited, pilot(0.3).edges[1])
  await limited.keyboard.up('Space')
  await at(limited, 4320)
  assert.match(await ui(limited, 'toast'), /Storage unavailable/)
  await limited.keyboard.press('Control+Alt+d')
  await limited.locator('#trials summary').click()
  assert.match(await ui(limited, 'localOnly'), /tab only/i)
  await limited.keyboard.press('Escape')
  await limited.locator('#next').click()
  assert.match(await ui(limited, 'partners'), /#001 × #002/)
  report.recovery = {
    invalidStorage: true,
    badChallenge: true,
    quota: true,
    noAudio: true,
    noBroadcast: true,
    inMemoryHandoff: true
  }
  await limited.close()
}

async function practice(url) {
  const p = await player(url, { width: 320, height: 640 })
  const edges = cycles(480, 0.65, 0)
  await p.keyboard.down('Space')
  for (const tick of [89, 184, 259]) {
    await at(p, tick)
    await image(p, 'narrow-' + tick)
    await checkLayout(p)
  }
  await p.setViewportSize(mobile)
  for (const [i, t] of edges.entries()) {
    if (!i) continue
    await at(p, t)
    await p.keyboard[i % 2 ? 'up' : 'down']('Space')
  }
  await at(p, 4320)
  const b = await store(p, SLOT),
    r = b.runs[0]
  assert.deepEqual(r.input.edges, edges)
  assert.ok(r.solo > 0 && r.relay > 0 && r.practice)
  assert.equal(b.scores.length, 0)
  for (const by of ['solo', 'duo']) {
    assert.equal(await ui(p, by + 'Rank'), '—')
    assert.match(await ui(p, by + 'Gap'), /Practice only/)
  }
  await p.locator('#next').click()
  assert.match(await ui(p, 'partners'), /#001 × #002/)
  report.practice = { solo: r.solo, duo: r.relay, entries: b.scores.length, handoff: true }
  await p.close()
}
async function reconnect(url) {
  const context = await browser.newContext({ viewport: desktop })
  const p = await context.newPage()
  watch(p)
  await p.addInitScript(manualClock)
  await ready(p, url)
  const wall = await context.newPage()
  watch(wall)
  await wall.addInitScript(() => {
    const now = Date.now
    window.age = 0
    Date.now = () => now() + window.age
    window.writes = 0
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (...args) {
      window.writes++
      return set.apply(this, args)
    }
  })
  await p.keyboard.down('Space')
  await at(p, 186)
  await p.keyboard.up('Space')
  await at(p, 330)
  await wall.goto(url + '?board=live')
  const current = () =>
    wall.waitForFunction(
      () =>
        document.body.classList.contains('racing') &&
        document.querySelector('#castRelay').textContent === '480'
    )
  await current()
  assert.match(await ui(wall, 'castFinal'), /PERFECT SYMMETRY/)
  assert.equal(await wall.evaluate(() => window.writes), 0)
  await wall.reload()
  await current()
  // Simulate a silent station, then resume the running flight.
  await wall.evaluate(() => {
    window.age += 10000
  })
  await wall.waitForFunction(() => !document.body.classList.contains('racing'))
  await at(p, 460)
  await current()
  assert.match(await ui(wall, 'castGate'), /2 \/ 9/)
  assert.equal(await wall.evaluate(() => window.writes), 0)
  report.wall = { lateJoin: true, reloaded: true, staleMs: 10000, resumedGate: 2, writes: 0 }
  await context.close()
}

let server
try {
  const root = baseline('m4').root
  await build({ root, base: './', logLevel: 'error' })
  server = await preview({ root, preview: { host: '127.0.0.1', port: 4963 } })
  report.m4 = await feedback(server.resolvedUrls.local[0], true)
  await server.close()
  server = await preview({ preview: { host: '127.0.0.1', port: 4964 } })
  const url = server.resolvedUrls.local[0]
  await reconnect(url)
  await practice(url)
  report.c2 = await feedback(url, false)
  await flight(url)
  await interrupted(url)
  await damaged(url)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify(report))
  if (process.argv.includes('--capture')) {
    mkdirSync('docs/evidence', { recursive: true })
    writeFileSync('docs/evidence/C2-recovery.json', JSON.stringify(report, null, 2) + '\n')
  }
  if (process.argv.includes('--snapshots')) {
    const dest = resolve('docs/snapshots/C2-fair')
    mkdirSync(dest, { recursive: true })
    for (const name of ['aligned.png', 'symmetry.png'])
      copyFileSync(resolve(folder, name), resolve(dest, name))
  }
} finally {
  writeFileSync(resolve(folder, 'recovery.json'), JSON.stringify(report, null, 2))
  await browser.close()
  await server?.close()
}
