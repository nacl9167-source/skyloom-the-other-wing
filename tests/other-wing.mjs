// Run against dist in the installed Chrome. The game owns the clock and every
// gameplay event is a real Space, mouse, or CDP touch event. No injected state.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { preview } from 'vite'
import { loom, tape, demoWing, pilot, rescueList } from '../src/stitch.ts'
import { SLOT } from '../src/archive.ts'
import { TRIAL_SLOT } from '../src/trials.ts'
const folder = resolve('.tmp/c2-live')
mkdirSync(folder, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = folder
const { chromium } = await import('playwright')
const server = await preview({ preview: { host: '127.0.0.1', port: 4952, open: false, strictPort: false } })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true
})
const errors = [],
  runs = [],
  shots = []
const report = { chrome: browser.version(), runs, shots, errors }
const url = server.resolvedUrls.local[0]
async function setup(mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: true,
    acceptDownloads: true
  })
  page.setDefaultTimeout(9000)
  page.on('pageerror', e => errors.push(String(e)))
  page.on('requestfailed', req => errors.push(req.url()))
  page.on('response', res => {
    if (res.status() >= 400) errors.push(String(res.status()))
  })
  page.on('console', e => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await page.addInitScript(() => {
    const intervals = []
    let previous = 0
    window.pacing = intervals
    function sample(t) {
      if (document.body?.dataset.mode === 'play') {
        if (previous) intervals.push(t - previous)
        previous = t
      } else previous = 0
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await page.goto(url)
  await page.locator('body[data-ready=true][data-mode=home]').waitFor()
  return page
}
const data = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), SLOT)
async function readResult(page, elapsed) {
  await page.locator('body[data-mode=result]').waitFor({ timeout: 42000 })
  const seconds = (Date.now() - elapsed) / 1000
  const pacing = await page.evaluate(() => {
    const intervals = window.pacing.splice(0).sort((a, b) => a - b)
    return {
      frames: intervals.length + 1,
      fps: Math.round((intervals.length * 10000) / intervals.reduce((a, b) => a + b, 0)) / 10,
      p95ms: Math.round(intervals[Math.floor(0.95 * intervals.length)] * 10) / 10
    }
  })
  assert.ok(pacing.frames > 1)
  const book = await data(page)
  const r = book.runs[0]
  const end = loom(r).frames.at(-1)
  for (const field of ['hits', 'knots', 'solo', 'relay', 'rescued', 'perfect', 'clutch'])
    assert.equal(r[field], end[field])
  runs.push({
    id: r.id,
    partner: r.partner,
    seconds,
    ...pacing,
    solo: r.solo,
    duo: r.relay,
    knots: r.knots,
    rescued: rescueList(r.rescued),
    perfect: rescueList(r.perfect),
    clutch: rescueList(r.clutch),
    firstFold: loom(r).stitches.find(s => s.relay)?.tick ?? null
  })
  console.log(runs.at(-1))
  return r
}
const tick = (page, t) =>
  page.waitForFunction(target => Number(document.querySelector('#view').dataset.tick) >= target, t)
async function shot(page, name) {
  await page.screenshot({ path: resolve(folder, name + '.png') })
  shots.push(name + '.png')
}
async function mobileZero() {
  const page = await setup(true)
  await page.locator('#language').click()
  const start = Date.now()
  const client = await page.context().newCDPSession(page)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 211, y: 405 }] })
  await tick(page, 310)
  assert.match(await page.locator('#chargeLabel').innerText(), /贪远了/)
  await page.screenshot({ path: resolve(folder, 'phone-late.png') })
  const r = await readResult(page, start)
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  assert.deepEqual(r.input.edges, [0])
  assert.equal(r.solo + r.relay, 0)
  assert.equal((await data(page)).scores.length, 0)
  for (const id of ['soloRank', 'duoRank']) assert.equal(await page.locator('#' + id).innerText(), '—')
  await page.waitForTimeout(850)
  await page.screenshot({ path: resolve(folder, 'phone-zero.png') })
  await page.locator('#next').click()
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 170, y: 430 }] })
  await tick(page, pilot(0.22).edges[1])
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.locator('#impact').filter({ hasText: '补翼成功' }).waitFor()
  await page.screenshot({ path: resolve(folder, 'phone-saved.png') })
  await page.close()
}
async function play() {
  const page = await setup(false)
  const beats = loom({ input: tape(), prior: demoWing(), demo: true }, false).patterns
  const key = page.keyboard,
    mouse = page.mouse
  const control = async (second, down) => {
    if (second) await mouse[down ? 'down' : 'up']()
    else await key[down ? 'down' : 'up']('Space')
  }
  for (const second of [false, true]) {
    if (second) {
      await page.locator('#next').click()
      assert.equal(await page.locator('#partners').innerText(), '#001 × #002')
      assert.match(await page.locator('#handoffRule').innerText(), /gold wing is now your blue wing/i)
      assert.match(await page.locator('#handoffAction').innerText(), /8\/9.*03/)
      await page.locator('#language').click()
      assert.equal(
        await page.locator('#handoffRule').innerText(),
        '上一棒画的金翼，现在就是你的蓝翼；沿着它画出你的金翼，两翼合蝶。'
      )
      assert.match(await page.locator('#handoffAction').innerText(), /留下 8 处翼.*补翼.*03/)
      await mouse.move(380, 510)
    }
    const edges = pilot(second ? 0.2 : 0.34).edges
    if (!second) edges[1] = demoWing().edges[1]
    const start = Date.now()
    for (const g of beats) {
      const i = g.i
      if (i) await tick(page, g.start - 17)
      await control(second, true)
      if (!second && i === 0) {
        await tick(page, 122)
        await shot(page, '01-loop')
      }
      if (!second && i === 2) {
        await tick(page, g.end - 42)
        assert.equal(await page.locator('#meter').getAttribute('class'), 'late')
      } else await tick(page, edges[i * 2 + 1])
      await control(second, false)
      if (second && i === 2) {
        await tick(page, g.start + 145)
        await shot(page, '03-stray')
      }
      if ((!second && i === 0) || (second && i === 2)) {
        const msg = second ? '惊险补翼' : 'Perfect Symmetry'
        await page.waitForFunction(
          s =>
            !document.querySelector('#callout').hidden &&
            document.querySelector('#impact').textContent.includes(s),
          msg,
          { timeout: 2900 }
        )
        if (second) assert.match(await page.locator('#bonus').innerText(), /#001 × #002/)
        await page.waitForTimeout(328)
        await shot(page, second ? '04-rescued' : '02-fold')
      }
    }
    if (second) {
      await tick(page, 4159)
      await shot(page, '05-finale')
    }
    const r = await readResult(page, start)
    assert.ok(r.knots >= 7)
    if (!second) {
      assert.equal(r.mask & 4, 0)
      assert.equal(r.perfect & 1, 1)
      assert.equal(r.demo, true)
      await page.waitForTimeout(850)
      await page.screenshot({ path: resolve(folder, 'first-poster.png') })
      assert.equal(r.hits, 8)
      assert.equal(await page.locator('#inviteWing').innerText(), 'I missed one wing. Can you mend it?')
    } else {
      const b = await data(page)
      assert.equal(r.partner, 1)
      assert.deepEqual(r.prior, b.runs[1].input)
      assert.equal(r.rescued & 4, 4)
      assert.equal(r.clutch & 4, 4)
      assert.equal(await page.locator('#inviteWing').innerText(), '我折好了左翼，你能让它飞起来吗？')
      await page.waitForTimeout(940)
      await shot(page, '06-poster')
      const png = page.waitForEvent('download')
      await page.locator('#export').click()
      const file = await (await png).path()
      const { PNG } = await import('pngjs')
      const { readFileSync } = await import('node:fs')
      const img = PNG.sync.read(readFileSync(file))
      assert.equal(img.width, 3600)
      assert.equal(img.height, 2280)
      await page.locator('#boardButton').click()
      assert.match(await page.locator('#duoRows').innerText(), /补翼.*03/)
      await page.screenshot({ path: resolve(folder, 'board.png') })
      await page.locator('#closeBoard').click()
      await page.locator('#language').click()
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(440)
      await page.screenshot({ path: resolve(folder, 'phone-card.png') })
      assert.equal(await page.locator('#print').evaluate(el => el.width), 1140)
      await key.press('Control+Alt+d')
      await page.locator('body[data-mode=inspect]').waitFor()
      await page.locator('#trials summary').click()
      assert.match(await page.locator('#trialRows').innerText(), /2 \/ 2/)
      const stats = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), TRIAL_SLOT)
      assert.equal(stats.plays, 2)
      assert.equal(stats.finished, 2)
      assert.equal(stats.restarts, 0)
      assert.equal(stats.duo, b.runs[0].relay + b.runs[1].relay)
      assert.equal(stats.firstTick, loom(b.runs[1]).stitches[0].tick)
      await page.locator('#trials summary').click()
      await page.locator('#scrub').evaluate(el => {
        el.value = '252'
        el.dispatchEvent(new Event('input'))
      })
      await tick(page, 252)
      await page.locator('#compare').click()
      await page.locator('#step').click()
      await tick(page, 253)
      await key.press('Escape')
      await page.reload()
      await page.locator('body[data-ready=true]').waitFor()
      assert.match(await page.locator('#pilot').innerText(), /#002/)
    }
  }
}
try {
  const tests = await Promise.allSettled([play(), mobileZero()])
  for (const t of tests) if (t.status === 'rejected') errors.push(t.reason.stack)
  assert.deepEqual(errors, [])
  assert.equal(shots.length, 6)
  if (process.argv.includes('--snapshots')) {
    const dest = resolve('docs/snapshots/C2-fair')
    mkdirSync(dest, { recursive: true })
    copyFileSync(resolve(folder, 'phone-saved.png'), resolve(dest, 'phone-saved.png'))
  }
  if (process.argv.includes('--capture')) {
    mkdirSync('docs/evidence', { recursive: true })
    writeFileSync('docs/evidence/C2-live.json', JSON.stringify(report, null, 2) + '\n')
  }
  console.log('Chrome', report.chrome, shots.length, 'screens', errors.length, 'errors')
} finally {
  writeFileSync(resolve(folder, 'chrome.json'), JSON.stringify(report, null, 2))
  await browser.close()
  await server.close()
}
