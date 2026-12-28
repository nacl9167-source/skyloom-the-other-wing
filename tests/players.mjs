// Real Chrome, real clock. The four flights only use normal keyboard events.
// Serve every request out of the exact public ZIP, including on the HTTPS test origin.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, copyFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import { historicalBuild } from './wing-baselines.mjs'
import { watch } from '../tools/stage.mjs'
import { initial, END, HZ, RULES, course, step, STANDARD } from '../src/physics.ts'
import { demo, fly, incoming, stats } from '../tools/runs.mjs'
const dir = resolve('.tmp/m4-verify')
mkdirSync(dir, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = resolve('.tmp')
const { chromium } = await import('playwright')
const archive = zipSync((await historicalBuild()).files)
const site = unzipSync(archive)
const base = 'https://booth.invalid/skyloom/'
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  png: 'image/png',
  svg: 'image/svg+xml'
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true
})
const desktop = { width: 1440, height: 900 },
  mobile = { width: 390, height: 844 }
const errors = [],
  flights = [],
  snapshots = []
const report = {
  chrome: browser.version(),
  clock: 'real time, Playwright keyboard',
  zip: createHash('sha256').update(archive).digest('hex'),
  flights,
  errors,
  snapshots
}
const ready = p => p.waitForSelector('body[data-ready=true]')
const read = (p, id) => p.locator('#' + id).innerText()
const at = (p, n) =>
  p.waitForFunction(t => Number(document.querySelector('#view').dataset.tick) >= t, n, { timeout: 5000 })
async function station() {
  const ctx = await browser.newContext({ viewport: desktop, hasTouch: true })
  await ctx.route('**/*', route => {
    const url = route.request().url()
    const name = url.slice(base.length).split('?')[0] || 'index.html'
    if (!url.startsWith(base) || !Object.hasOwn(site, name)) throw Error('Not a local asset: ' + name)
    return route.fulfill({ body: Buffer.from(site[name]), contentType: types[name.split('.').at(-1)] })
  })
  const wall = await ctx.newPage(),
    p = await ctx.newPage()
  watch(p, errors)
  watch(wall, errors)
  await Promise.all([p.goto(base), wall.goto(base + '?board=live')])
  await Promise.all([ready(p), ready(wall)])
  await p.bringToFront()
  await p.evaluate(() => {
    window.hints = []
    const help = document.querySelector('#rescue')
    new MutationObserver(() => {
      const hint = help.hidden ? '' : help.innerText
      if (window.hints.at(-1)?.text !== hint)
        window.hints.push({ tick: Number(document.querySelector('#view').dataset.tick), text: hint })
    }).observe(help, { childList: true, subtree: true, attributes: true })
    for (const key of ['keydown', 'keyup'])
      document.addEventListener(key, e => {
        if (e.code === 'Space') window.lastEdge = Number(document.querySelector('#view').dataset.tick || 0)
      })
  })
  return { p, wall, ctx }
}
const screens = new WeakMap()
async function screen(p) {
  if (!screens.has(p)) screens.set(p, await p.context().newCDPSession(p))
  return screens.get(p)
}
async function shot(p, name) {
  const lang = await p.locator('html').getAttribute('lang')
  const file =
    (p.viewportSize().width === 390 ? 'mobile-' : 'desktop-') + lang.slice(0, 2) + '-' + name + '.png'
  // Use the same Chrome session that set the device scale for an unscaled readback.
  const cdp = await screen(p)
  const png = Buffer.from(
    (await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true })).data,
    'base64'
  )
  writeFileSync(join(dir, file), png)
  const portrait = p.viewportSize().width === mobile.width
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], portrait ? [780, 1688] : [1440, 900])
  const overflow = await p.evaluate(() => {
    const bad = []
    const box = el => el.getBoundingClientRect()
    for (const el of document.querySelectorAll(
      '#rescue,#flightCard,#scoreCard,#takeaway,#next,#board[open],#cast,#print,.rankLine,#callout,.invite'
    )) {
      const r = box(el)
      if (!r.width || getComputedStyle(el).visibility === 'hidden') continue
      if (
        r.top < -1 ||
        r.left < -1 ||
        r.bottom > innerHeight + 1 ||
        r.right > innerWidth + 1 ||
        (el.id !== 'callout' && el.scrollWidth > el.clientWidth + 1)
      )
        bad.push([el.id, r.toJSON()])
    }
    return bad
  })
  assert.deepEqual(overflow, [], file + ' overflow ' + JSON.stringify(overflow))
  snapshots.push(file)
}
async function resize(p, size) {
  await p.setViewportSize(size)
  const session = await screen(p)
  await session.send('Emulation.setDeviceMetricsOverride', {
    ...size,
    mobile: size === mobile,
    deviceScaleFactor: size === mobile ? 2 : 1
  })
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}
async function switchView(p, zh) {
  await resize(p, zh ? mobile : desktop)
  if ((await p.locator('html').getAttribute('lang')).startsWith('zh') !== zh)
    await p.locator('#language').click()
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}
async function empty(p, track, zh = false) {
  assert.equal(await p.locator('#' + track + 'Rows tr').count(), 0)
  const invite = track + 'Empty'
  assert.ok(await p.locator('#' + invite).isVisible())
  assert.equal(
    await read(p, invite),
    track === 'solo'
      ? zh
        ? '穿过 1 门，抢占榜首'
        : 'Pass 1 gate to claim #1'
      : zh
        ? '织出 1 结，抢占榜首'
        : 'Weave 1 knot to claim #1'
  )
}
async function startNext(p, keyboard = false) {
  if (keyboard) await p.keyboard.press('Space')
  else await p.locator('#next').click()
  await p.waitForSelector('body[data-mode=handoff]')
  assert.match(await read(p, 'pilot'), /#001/)
  assert.equal(await p.locator('#view').getAttribute('data-tick'), '0')
}
// Decisions spaced 200–250 ms apart. Integrate the observed key timestamps,
// never read or alter the game's live position, wind, score or storage.
async function steer(p, prior, mode) {
  const f = initial(),
    wind = incoming(prior),
    gates = course()
  let held = false
  const advance = t => {
    while (f.tick < Math.min(t, END)) step(f, held, gates, wind, STANDARD)
  }
  for (let n = 0; n < END - 30; n += mode === 'both' ? 30 : 24) {
    if (n) await at(p, n)
    const tick = await p.evaluate(() => Number(document.querySelector('#view').dataset.tick || 0))
    advance(tick)
    const gate = gates[Math.min(8, f.gates)]
    const seek = mode !== 'solo' && gate.tick - f.tick > RULES.cut && !f.ready
    const aim = seek
      ? wind[Math.max(gate.tick - RULES.open, Math.min(gate.tick - RULES.cut, f.tick + 22))]
      : gate.y + (mode === 'both' ? 0.032 : 0)
    const down = (mode === 'correct' && n < 2 * HZ) || f.y + f.v * (mode === 'solo' ? 0.21 : 0.165) > aim
    if (down !== held) {
      if (down) await p.keyboard.down('Space')
      else await p.keyboard.up('Space')
      advance(await p.evaluate(() => window.lastEdge))
      held = down
    }
    if (mode === 'correct' && n === 1008) await shot(p, '30-correction-knot')
  }
}
async function finish(p, scenario, started, prior) {
  await p.waitForSelector('body[data-mode=result]', { timeout: 46000 })
  const ms = Math.round(performance.now() - started)
  await p.keyboard.up('Space')
  const { r, labels, hints, scores } = await p.evaluate(() => {
    const b = JSON.parse(localStorage.getItem('skyloom.v1'))
    const hints = window.hints
    window.hints = []
    return {
      r: b.runs[0],
      scores: b.scores.length,
      hints,
      labels: ['soloRank', 'soloGap', 'duoRank', 'duoGap'].map(id => document.getElementById(id).innerText)
    }
  })
  const row = {
    scenario,
    ms,
    edges: r.input.edges,
    hints,
    scores,
    id: r.id,
    partner: r.partner,
    hits: r.hits,
    knots: r.knots,
    solo: r.solo,
    relay: r.relay,
    labels
  }
  flights.push(row)
  console.log(scenario, ms, 'ms', stats(r), labels)
  assert.deepEqual(r.prior, prior)
  assert.deepEqual(stats(r), stats(fly(r.input, prior)[END]))
  assert.equal(await p.locator('#switchCode').isVisible(), !!(r.solo || r.relay))
  await p.locator('#finish').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  return { r, row, labels }
}
try {
  const first = await station()
  const { p, wall } = first
  let start = performance.now()
  await p.keyboard.down('Space')
  await at(p, 286)
  assert.equal(await read(p, 'steer'), 'Release to dive')
  await shot(p, '23-ceiling')
  await at(p, 460)
  await shot(p, '24-miss')
  await switchView(p, true)
  assert.equal(await read(p, 'steer'), '松开下滑')
  await at(p, 675)
  await shot(p, '23-ceiling')
  await switchView(p, false)
  const zero = await finish(p, 'hold', start, demo)
  assert.deepEqual(stats(zero.r), [0, 0, 0, 0])
  assert.deepEqual(zero.row.edges, [0])
  assert.ok(zero.row.hints[0].tick <= 2 * HZ)
  assert.equal(zero.row.scores, 0)
  assert.deepEqual(zero.labels, [
    '—',
    'Unranked · Tap and release to steer through a gate',
    '—',
    'Unranked · Ride the blue wind until gold, then cut to the gate'
  ])
  await shot(p, '25-unranked')
  await wall.waitForFunction(() => document.querySelector('#onAir').innerText === 'FINISH')
  await empty(wall, 'solo')
  await empty(wall, 'duo')
  assert.ok(!(await wall.locator('#cast.record').count()))
  await shot(wall, '26-wall-empty')
  await p.locator('#boardButton').click()
  await empty(p, 'solo')
  await empty(p, 'duo')
  await shot(p, '27-empty')
  await p.locator('#closeBoard').click()
  await resize(p, mobile)
  await p.waitForFunction(() => document.querySelector('#print').width === 1140)
  await shot(p, '25-unranked')
  await switchView(p, true)
  assert.equal(await read(p, 'soloGap'), '未上榜 · 轻按与松开交替，穿过 1 门即可上榜')
  assert.equal(await read(p, 'duoGap'), '未上榜 · 贴住蓝风蓄到金光，再切向门心织结')
  await shot(p, '25-unranked')
  await p.locator('#boardButton').click()
  await empty(p, 'solo', true)
  await empty(p, 'duo', true)
  await shot(p, '27-empty')
  await p.locator('#closeBoard').click()
  await resize(p, desktop)
  await p.waitForFunction(() => document.querySelector('#print').width === 1680)
  await shot(p, '25-unranked')
  await switchView(p, false)
  await startNext(p)
  await p.waitForTimeout(950)
  await shot(p, '28-true-trail')
  start = performance.now()
  await steer(p, zero.r.input, 'correct')
  const recovery = await finish(p, 'correct', start, zero.r.input)
  assert.ok(recovery.r.partner === 1 && recovery.r.hits === 9 && recovery.r.knots >= 6)
  assert.ok(Math.abs(recovery.row.edges[1] - 2 * HZ) <= 10)
  assert.ok(recovery.row.hints[0].tick < recovery.row.edges[1])
  assert.equal(recovery.row.hints[0].text, 'Release to dive')
  assert.ok(recovery.row.hints[1].tick <= recovery.row.edges[1] + 12 && !recovery.row.hints[1].text)
  assert.equal(recovery.labels.filter(x => x === 'New daily best!').length, 2)
  await shot(p, '31-comeback')
  await first.ctx.close()

  const { p: q, ctx, wall: w } = await station()
  start = performance.now()
  await steer(q, demo, 'solo')
  const solo = await finish(q, 'solo', start, demo)
  assert.ok(solo.r.solo > 0 && solo.r.hits === 9 && solo.r.relay === 0)
  assert.deepEqual(solo.labels, ['#1', 'New daily best!', '—', zero.labels[3]])
  await shot(q, '32-solo')
  await q.locator('#boardButton').click()
  await empty(q, 'duo')
  assert.equal(await q.locator('#soloRows tr').count(), 1)
  await shot(q, '33-single-board')
  await q.locator('#closeBoard').click()
  await switchView(q, true)
  await shot(q, '32-solo')
  await empty(w, 'duo', true)
  await shot(w, '34-wall-solo')
  await switchView(q, false)
  await startNext(q, true)
  start = performance.now()
  await steer(q, solo.r.input, 'both')
  const both = await finish(q, 'both', start, solo.r.input)
  assert.ok(both.r.hits === 9 && both.r.knots >= 7 && both.r.solo > 5000)
  assert.equal(both.labels[2], '#1')
  const gap = solo.r.solo - both.r.solo
  assert.ok(gap > 0)
  assert.deepEqual(both.labels.slice(0, 2), ['#2', gap.toLocaleString('en-US') + ' pts behind #1'])
  await shot(q, '35-ranked')
  await q.locator('#boardButton').click()
  assert.equal(await q.locator('#soloRows tr').count(), 2)
  assert.equal(await q.locator('#duoRows tr').count(), 1)
  await q.locator('#closeBoard').click()
  await switchView(q, true)
  await shot(q, '35-ranked')
  await startNextForTouch(q)
  await ctx.close()
  assert.deepEqual(errors, [])
  if (process.argv.includes('--capture')) {
    const dest = resolve('docs/snapshots/M4')
    mkdirSync(dest, { recursive: true })
    for (const file of snapshots) copyFileSync(join(dir, file), join(dest, file))
  }
  console.log(snapshots.length, 'snapshots, 0 browser errors')
} finally {
  writeFileSync(join(dir, 'players.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
async function startNextForTouch(p) {
  await p.locator('#next').tap()
  await p.locator('#launch').tap()
  await p.waitForSelector('#rescue.pulse', { timeout: 5200 })
  assert.equal(await read(p, 'steer'), '按住抬升')
  await shot(p, '29-floor')
  await p.touchscreen.tap(194, 440)
  await p.waitForSelector('#rescue', { state: 'hidden', timeout: 1100 })
  report.touch = await p.evaluate(() => window.hints.slice(-2))
}
