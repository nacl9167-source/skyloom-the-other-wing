// Exercise the built site through Chrome. Only the animation clock is stepped
// for exact frame captures. Inputs travel through Playwright and Chrome CDP.
import { PNG } from 'pngjs'
import jsQR from 'jsqr'
import { receipt, decodeChallenge, challengeURL } from '../src/ticket.ts'
import { readSky } from './screen.mjs'
import { historicalBuild } from './wing-baselines.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { END, HZ, step, course, initial, STANDARD, SCHEMA, wake, trail, demoPilot } from '../src/physics.ts'
import { demo, warmup, comeback, fly, stats } from '../tools/runs.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const tmp = resolve('.tmp')
const out = join(tmp, 'm4-verify')
mkdirSync(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = tmp
process.env.PLAYWRIGHT_BROWSERS_PATH = join(tmp, 'pw')
const { chromium } = await import('playwright')
const { preview } = await import('vite')
const executablePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const args = process.argv.slice(2)
const liveOnly = args.includes('--live')
const publishShots = args.includes('--capture')
const { root: historical } = await historicalBuild()
const server = await preview({ root: historical, preview: { host: '127.0.0.1', port: 4187, open: false } })
const origin = server.resolvedUrls.local[0]
const errors = []
const reports = []
const shots = []
const fmt = n => n.toLocaleString('en-US')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const actual = async p => p.evaluate(() => JSON.parse(localStorage.getItem('skyloom.v1')))
const mode = p => p.locator('body').getAttribute('data-mode')
const tick = async p => Number(await p.locator('#view').getAttribute('data-tick'))
const frameStats = p =>
  p.evaluate(() => {
    const v = window.drawSurface ?? document.querySelector('#view')
    const small = document.createElement('canvas')
    small.width = 32
    small.height = 20
    const c = small.getContext('2d')
    c.drawImage(v, 0, 0, 32, 20)
    const data = c.getImageData(0, 0, 32, 20).data
    const blue = data.filter((_, i) => i % 4 === 2)
    return {
      avg: Math.round(blue.reduce((s, n) => s + n) / blue.length),
      range: Math.max(...blue) - Math.min(...blue)
    }
  })
async function checkSky(p) {
  const b = await frameStats(p)
  assert.ok(b.avg > 65 && b.range > 42, JSON.stringify(b))
}
async function renderer(p) {
  return p.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'No WebGL'
  })
}
function monitor(p, base = origin) {
  p.on('pageerror', err => errors.push('pageerror: ' + err.message))
  p.on('console', msg => {
    if (msg.type() === 'error') errors.push('console: ' + msg.text())
  })
  p.on('requestfailed', req => errors.push('asset: ' + req.url().split('/').at(-1)))
  p.on('request', req => {
    if (!req.url().startsWith(base) && !req.url().startsWith('blob:') && !req.url().startsWith('data:'))
      errors.push('unexpected request')
  })
  p.on('dialog', d => {
    errors.push('unexpected dialog')
    void d.dismiss()
  })
}
function clockSetup() {
  // A transferred DOM canvas is only a presentation placeholder. The old surface
  // may still be queued when the simulation clock is stepped between paints.
  // Read the actual drawing target here, then independently test the screenshot.
  const transfer = HTMLCanvasElement.prototype.transferControlToOffscreen
  if (transfer)
    HTMLCanvasElement.prototype.transferControlToOffscreen = function () {
      const target = transfer.call(this)
      if (this.id === 'view') window.drawSurface = target
      return target
    }
  // Tap the game's own output node. Never request a microphone or device.
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (destination, ...args) {
    if (destination === this.context.destination) {
      const analyser = this.context.createAnalyser()
      analyser.fftSize = 2048
      connect.call(this, analyser)
      window.signal = () => {
        const data = new Float32Array(analyser.fftSize)
        analyser.getFloatTimeDomainData(data)
        return Math.max(...data.map(Math.abs))
      }
    }
    return connect.call(this, destination, ...args)
  }
  let now = 1000
  const waiting = new Map()
  let serial = 0
  performance.now = () => now
  window.requestAnimationFrame = cb => {
    waiting.set(++serial, cb)
    return serial
  }
  window.cancelAnimationFrame = id => waiting.delete(id)
  window.stepClock = (ticks, once = false) => {
    do {
      const portion = once ? ticks : Math.min(27, ticks)
      now += (portion * 1000) / 120
      ticks -= portion
      const current = [...waiting.values()]
      waiting.clear()
      current.forEach(cb => cb(now))
    } while (ticks > 1e-9)
  }
}
const advance = (p, n, once = false) => p.evaluate(([n, s]) => window.stepClock(n, s), [n, once])
function checkLayout() {
  const problems = []
  const visible = id => {
    const el = document.querySelector(id)
    if (!el || el.getClientRects().length === 0 || getComputedStyle(el).visibility === 'hidden') return null
    return el
  }
  for (const sel of [
    '#pilot',
    '#chargeLabel',
    '#meter',
    '#percent',
    '#hintText',
    '.identity',
    '.invitation',
    '.eyebrow',
    '#fly',
    '#scores',
    '#boardButton',
    '#debugButton',
    '#print',
    '.actions',
    '#export',
    '#next',
    '#delta',
    '#compare',
    '#scrub',
    '#telemetry',
    '.legend',
    '#stamp',
    '#tick',
    '#recording',
    '#progress',
    '#board[open]',
    '#ops[open]',
    '#lab[open]',
    '#flightCard',
    '#takeaway',
    '#launch',
    '#duration',
    '#diagnose',
    '#partners',
    '#callout',
    '#soloRank',
    '#duoRank',
    '#duoGap',
    '#soloGap',
    '#leg',
    '#knots'
  ]) {
    const el = visible(sel)
    if (!el) continue
    const rect = el.getBoundingClientRect()
    if (rect.left < -1 || rect.top < -1 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1)
      problems.push(sel + ' outside ' + JSON.stringify(rect))
    if (sel === '#callout') {
      // The radial ::before halo is intentionally 200% wide. Measure both
      // actual glyph runs, including transforms, instead of that decoration.
      for (const label of el.querySelectorAll('#impact,#bonus')) {
        const range = document.createRange()
        range.selectNodeContents(label)
        const b = range.getBoundingClientRect()
        if (
          b.left < rect.left - 1 ||
          b.right > rect.right + 1 ||
          b.top < -1 ||
          b.bottom > innerHeight + 1 ||
          range.getClientRects().length !== 1
        )
          problems.push(label.id + ' overflow ' + JSON.stringify(b))
      }
    } else if (sel === '#fly' || sel === '.invitation') {
      // The breathing outer ring intentionally extends beyond this box. Check the actual labels.
      for (const span of el.querySelectorAll('span')) {
        if (!span.getClientRects().length) continue
        const box = span.getBoundingClientRect()
        if (box.left < rect.left - 1 || box.right > rect.right + 1) problems.push(sel + ' label overflow')
      }
    } else if (el.clientWidth && el.scrollWidth > el.clientWidth + 2) problems.push(sel + ' overflow')
  }
  for (const [a, b] of [
    ['#scores', 'nav'],
    ['#windSource', 'nav'],
    ['#chargeLabel', '#percent'],
    ['#meter', '#debugButton'],
    ['#windSource', '#meter'],
    ['#windSource', '#debugButton'],
    ['#boardButton', '#debugButton'],
    ['#print', '#bar'],
    ['#print', '.actions'],
    ['.actions', '#debugButton'],
    ['#stamp', '#tick'],
    ['#gateHint', '#progress'],
    ['#gateHint', '#scores'],
    ['#chain', '#meter'],
    ['#leg', '#scores'],
    ['#leg', '#progress'],
    ['#leg', 'nav'],
    ['#paper', '#flightCard'],
    ['#flightCard', '#print'],
    ['#qrTap', '#scoreCard'],
    ['#boardButton', '#duration'],
    ['#callout', '#leg'],
    ['#castGate', '#castTrack']
  ]) {
    const r = visible(a)?.getBoundingClientRect(),
      s = visible(b)?.getBoundingClientRect()
    if (
      r &&
      s &&
      Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top) + 1 &&
      Math.min(r.right, s.right) > Math.max(r.left, s.left) + 1
    )
      problems.push(a + ' touches ' + b)
  }
  return problems
}
async function verify(browser, mobile, cn) {
  const width = mobile ? 390 : 1440,
    height = mobile ? 844 : 900
  const key = (mobile ? 'mobile' : 'desktop') + (cn ? '-zh' : '-en')
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    hasTouch: mobile,
    isMobile: mobile,
    acceptDownloads: true,
    reducedMotion: 'reduce'
  })
  page.setDefaultTimeout(8500)
  // Serve the hosted QR variant with an intercepted origin. Every HTTP
  // request is fulfilled by the local preview. No remote host is contacted.
  const base = cn ? 'https://booth.invalid/skyloom/' : origin
  if (cn)
    await page.route(/^https?:/, async route => {
      const url = route.request().url()
      if (!url.startsWith(base)) return route.abort()
      const local = await page.request.get(origin + url.slice(base.length), { maxRedirects: 0 })
      return route.fulfill({ response: local })
    })
  monitor(page, base)
  const client = await page.context().newCDPSession(page)
  await page.addInitScript(clockSetup)
  await page.goto(base)
  await page.waitForSelector('body[data-ready=true]')
  const gpu = await renderer(page)
  assert.match(gpu, /SwiftShader/i)
  await advance(page, 140)
  const text = sel => page.locator(sel).innerText()
  const center = async id => {
    const b = await page.locator(id).boundingBox()
    assert(b, id + ' not visible')
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const click = async id => {
    const [x, y] = await center(id)
    if (mobile) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
  }
  const shot = async name => {
    await checkSky(page)
    const layout = await page.evaluate(checkLayout)
    if (layout.length) await page.screenshot({ path: join(out, 'layout-' + key + '-' + name + '.png') })
    assert.deepEqual(layout, [], key + ' ' + name + ' layout')
    const file = key + '-' + name + '.png'
    const png = await page.screenshot({ path: join(out, file), animations: 'disabled' })
    const screen = readSky(
      png,
      name.includes('inspector')
        ? mobile
          ? [0.02, 0.08, 0.98, 0.43]
          : [0.01, 0.19, 0.71, 0.78]
        : /board|ops|lab|qr/.test(name)
          ? [0, 0.12, 0.02, 0.91]
          : undefined,
      /board|ops|lab|qr/.test(name) ? 64 : 105
    )
    const min = /board|lab|qr|ops/.test(name) ? 55 : 90
    assert.ok(
      screen.mean > min && screen.contrast > 20 && screen.sky > 7,
      file + ' missing sky ' + JSON.stringify(screen)
    )
    shots.push(file)
  }

  const readCode = async id => {
    const rect = await page.locator(id).boundingBox()
    const png = PNG.sync.read(await page.screenshot({ clip: rect, animations: 'disabled' }))
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
    assert.ok(decoded, id + ' QR not readable from Chrome ' + key)
    return decoded.data
  }
  assert.equal(await mode(page), 'home')
  assert.equal(await text('#pilot'), 'Demo Pilot')
  assert.equal(await text('#fly'), 'Hold / Tap to Launch')
  await click('#language')
  assert.equal(await text('#fly'), '按住或轻触起飞')
  if (!cn) await click('#language')
  await advance(page, 1)
  await shot('01-title')
  assert.equal(await page.locator('#debugButton').isVisible(), false)
  await page.keyboard.press('d')
  assert.equal(await mode(page), 'home')
  for (const state of ['true', 'false']) {
    await click('#sound')
    assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), state)
  }
  let down = false
  const [x, y] = await center('#fly')
  const press = async (state, keyboard = false) => {
    if (state === down) return
    down = state
    if (keyboard) {
      if (state) await page.keyboard.down('Space')
      else await page.keyboard.up('Space')
    } else if (mobile) {
      await client.send('Input.dispatchTouchEvent', {
        type: down ? 'touchStart' : 'touchEnd',
        touchPoints: down ? [{ x, y }] : []
      })
    } else {
      await page.mouse.move(x, y)
      if (state) await page.mouse.down()
      else await page.mouse.up()
    }
  }

  const runTape = async (tape, prior, index) => {
    const reference = fly(tape, prior)
    const special =
      index === 0
        ? [88, 264, 265, 1535, 2032]
        : [87, 178, 264, 265, 323, 454, 599, 600, 2035, 2515, 3422, 4036, 4188, 4250]
    const events = Array.from(new Set([...special, ...tape.edges, END])).sort((a, b) => a - b)
    let n = 0
    for (const target of events) {
      if (target > n) await advance(page, target - n + (n === 0 ? 0.001 : 0))
      if (target > 0) assert.equal(await tick(page), target, key + ' tick at ' + target)
      n = target
      if (tape.edges.includes(n)) await press(!down, index === 1)
      if (n === END) break
      assert.equal(await mode(page), 'play')
      if (!n) continue
      const t = reference[n]
      const result = await page.evaluate(() => ({
        cue: !document.querySelector('#gateHint').hidden,
        gate: document.querySelector('#gateHint').dataset.gate,
        pct: document.querySelector('#percent').textContent,
        ready: document.querySelector('#meter').classList.contains('ready'),
        kind: document.querySelector('#callout').dataset.kind
      }))
      const cue = n < 180 || (n >= 420 && n < 600)
      assert.equal(result.cue, cue, key + ' cue ' + n)
      if (cue) assert.equal(Number(result.gate), n < 180 ? 1 : 2)
      assert.equal(result.ready, t.ready, 'early signal ' + n)
      assert.equal(result.pct, Math.floor(t.reserve * 100) + '%')
      if (n === 264 || n === 265) assert.equal(t.ready, n === 265)
      if (!index) {
        if (n === 1535 || n === 2032) {
          assert.equal(result.kind, n === 1535 ? 'core' : 'pass')
          if (!mobile) await shot(n === 1535 ? '02-perfect' : '02-pass')
        }
        continue
      }
      const names = {
        87: '04-guide',
        178: '05-wind',
        265: '06-ready',
        454: '07-knot',
        2035: '08-miss',
        2515: '09-recover',
        3422: '10-streak',
        4036: '11-final',
        4188: '12-resonance'
      }
      if (n === 265)
        assert.equal(await text('#chargeLabel'), cn ? '蓄风就绪 · 切向门心' : 'Wind ready · Cut to the gate')
      if (n === 2035 || n === 2515) assert.equal(result.kind, n === 2035 ? 'miss' : 'relay')
      if (n === 2035) {
        assert.equal(await text('#impact'), cn ? '差一点！' : 'So close!')
        assert.match(await text('#bonus'), /Streak broken|连击中断/)
      }
      if (n === 2515) assert.match(await text('#bonus'), /Back on track!|漂亮追回！/)
      if (n === 4250) assert.equal(await page.locator('#meter').isVisible(), false)
      if (names[n]) await shot(names[n])
    }
    await press(false, index === 1)
    assert.equal(await mode(page), 'result')
    await advance(page, 101)
    const info = await actual(page),
      r = info.runs[0]
    assert.deepEqual(r.input, tape)
    assert.deepEqual(r.prior, prior)
    assert.deepEqual(stats(r), stats(reference[END]))
    assert.equal(info.schema, SCHEMA)
    return r
  }
  const run = await runTape(warmup, demo, 0)
  assert.equal(run.id, 1)
  assert.equal(run.demo, true)
  await click('#next')
  assert.equal(await mode(page), 'handoff')
  await advance(page, 92)
  await shot('03-transfer')
  await advance(page, HZ * 5)
  assert.equal(await tick(page), 0)
  assert.equal(await mode(page), 'handoff')
  assert.equal(await text('#pilot'), cn ? '飞行员 #001' : 'Pilot #001')
  const second = await runTape(comeback, warmup, 1)
  assert.equal(second.partner, 1)
  assert.equal(second.priorKnots, run.mask)
  assert.equal(await text('#soloRank'), '#2')
  assert.equal(await text('#duoRank'), '#1')
  assert.ok((await text('#soloGap')).includes('332'))
  assert.equal(await text('#duoGap'), cn ? '今日新纪录！' : 'New daily best!')
  await shot('13-poster')
  assert.equal(await readCode('#code'), receipt(second))
  await click('#qrTap')
  assert.equal(await readCode('#bigCode'), receipt(second))
  await shot('14-qr')
  await click('#closeScan')
  let pitch = challengeURL(second, 'https://event.example/skyloom/')
  assert.equal(await page.locator('#switchCode').isVisible(), cn)
  if (cn) {
    await click('#switchCode')
    await click('#qrTap')
    pitch = await readCode('#bigCode')
    assert.equal(pitch, challengeURL(second, base))
    assert.deepEqual(decodeChallenge(pitch.split('#relay=')[1]).prior, second.prior)
    await shot('14-qr-challenge')
    await click('#closeScan')
    await click('#switchCode')
    assert.equal(await readCode('#code'), receipt(second))
  }
  const pngSignature = () => page.locator('#print').evaluate(c => c.toDataURL('image/png').slice(-80000))
  const before = await pngSignature()
  await advance(page, 103)
  assert.notEqual(await pngSignature(), before, 'poster must animate')
  const pngPath = join(out, key + '-poster.png')
  const exportingAt = performance.now()
  const [item] = await Promise.all([
    page.waitForEvent('download', { timeout: 25000 }),
    click('#export')
  ]).catch(async err => {
    console.error(key, 'export failed', await text('#export'), await mode(page))
    await page.screenshot({ path: join(out, key + '-failed-export.png') })
    throw err
  })
  await item.saveAs(pngPath)
  const exportMs = Math.round(performance.now() - exportingAt)
  assert.equal(await text('#export'), cn ? '已导出 PNG' : 'PNG exported')
  assert.match(item.suggestedFilename(), /^SKYLOOM-.+\.png$/)
  const png = readFileSync(pngPath)
  assert.ok(png.length > 150000)
  assert.equal(png.subarray(1, 4).toString(), 'PNG')
  const dims = [png.readUInt32BE(16), png.readUInt32BE(20)]
  assert.deepEqual(dims, mobile ? [2280, 3000] : [3600, 2280])
  await click('#boardButton')

  assert.match(await text('#soloRows'), /#001[\s\S]+#002/)
  assert.match(await text('#duoRows'), /#001 × #002[\s\S]+#001/)
  assert.equal(await page.locator('#reset').isVisible(), false)
  await shot('15-board')
  await click('#closeBoard')
  await page.keyboard.press('Control+Alt+o')
  await shot('16-ops')
  await click('#reset')
  await click('#reset')
  assert.equal((await actual(page)).scores.length, 2)
  await click('#debugButton')
  await advance(page, 1)
  assert.equal(await mode(page), 'inspect')
  const events = second.input,
    baseline = fly(events, warmup)
  await click('#step')
  await advance(page, 1)
  assert.equal(await tick(page), 1)
  await click('#back')
  await advance(page, 1)
  assert.equal(await tick(page), 0)
  await page.selectOption('#speed', { label: '2×' })
  await click('#play')
  await advance(page, 60.001)
  await click('#play')
  assert.equal(await tick(page), 120)
  await page.locator('#scrub').fill('332')
  await page.locator('#gravity').fill('.88')
  await page.locator('#lift').fill('.82')
  await page.locator('#flow').fill('.72')
  await click('#compare')
  await advance(page, 1)
  const changed = fly(events, warmup, { gravity: 0.88, lift: 0.82, flow: 0.72 })
  const diff = (changed[332].y - baseline[332].y).toFixed(4)
  const delta = await text('#delta')
  assert.ok(
    delta.includes(fmt(changed[END].solo + changed[END].relay)) && delta.includes(diff) && diff !== '0.0000',
    delta
  )
  assert.ok(
    await page.locator('#delta').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 1),
    'comparison outside viewport'
  )
  assert.ok(delta.includes(cn ? '调整' : 'Adjusted'))
  assert.match(delta, cn ? /1 个彩结/ : /1 knot\b(?!s)/)
  assert.match(delta, cn ? /8 个彩结/ : /8 knots\b/)
  await shot('17-inspector')
  await click('#diagnose')
  assert.equal((await text('#beforeFree')).trim(), '24 / 35')
  assert.equal((await text('#afterFree')).trim(), '0 / 35')
  assert.match(await text('#chaseResult'), /35 \/ 35/)
  await shot('18-lab')
  await click('#closeLab')
  await click('#defaults')
  await advance(page, 1)
  assert.doesNotMatch(await text('#delta'), /Adjusted|调整/)
  await page.keyboard.press('Escape')
  assert.equal(await mode(page), 'result')
  await advance(page, HZ * 14.95, true)
  assert.equal(await mode(page), 'result')
  await advance(page, HZ * 0.06, true)
  assert.equal(await mode(page), 'auto')
  await advance(page, HZ * 1.4)
  if (!mobile) await shot('19-attract')
  await advance(page, END)
  assert.equal(await mode(page), 'home')
  await advance(page, HZ * 15.1, true)
  assert.equal(await mode(page), 'auto')
  await page.keyboard.down('Space')
  await advance(page, 70)
  assert.equal(await mode(page), 'play')
  await page.keyboard.up('Space')
  await sleep(240)
  const peak = await page.evaluate(() => window.signal())
  assert.ok(peak > 0.0005, 'missing Web Audio output')
  await click('#sound')
  await sleep(250)
  const muted = await page.evaluate(() => window.signal())
  assert.ok(muted < 0.0001, 'mute failed')
  await click('#sound')
  const t0 = await tick(page)
  await page.keyboard.press('d')
  assert.equal(await mode(page), 'play')
  await page.keyboard.press('Control+Alt+d')
  assert.equal(await mode(page), 'inspect')
  await advance(page, 360)
  await click('#closeDebug')
  await advance(page, 12)
  assert.ok(Math.abs((await tick(page)) - t0 - 12) <= 1)
  await advance(page, 15.1 * HZ, true)
  assert.equal(await mode(page), 'auto')
  await page.reload()
  await page.waitForSelector('[data-ready=true]')
  await advance(page, 1)
  assert.equal(await text('#pilot'), cn ? '飞行员 #002' : 'Pilot #002')
  const saved = await actual(page)
  assert.equal(saved.runs.length, 2)
  assert.equal(saved.scores.length, 2)
  await page.keyboard.press('Control+Alt+d')
  assert.equal(await mode(page), 'inspect')
  await page.selectOption('#recording', { index: 1 })
  await advance(page, 1)
  assert.ok((await text('#delta')).includes(fmt(run.relay + run.solo)))
  await click('#closeDebug')
  assert.equal(await mode(page), 'home')
  if (mobile) {
    // Two fingertips together open the hidden operator panel.
    const points = await Promise.all(
      ['#sound', '#language'].map(async (id, i) => {
        const [x, y] = await center(id)
        return { x, y, id: i + 1 }
      })
    )
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
    await sleep(2200)
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.equal(await page.locator('#ops').isVisible(), true)
  } else await page.keyboard.press('Control+Alt+o')
  const [rx, ry] = await center('#reset')
  await page.mouse.move(rx, ry)
  await page.mouse.down()
  await sleep(2130)
  await page.mouse.up()
  assert.equal((await actual(page)).scores.length, 0)
  assert.deepEqual((await actual(page)).runs, saved.runs)
  const code = pitch.split('#relay=')[1]
  assert.ok(decodeChallenge(code))
  await page.goto(base + '?scan=1#relay=' + code)
  await page.waitForSelector('[data-ready=true]')
  await advance(page, 1)
  assert.match(await text('#pitch'), /#002/)
  assert.match(await text('#pilot'), /#001/)
  await click('#fly')
  await advance(page, 29)
  assert.equal(await mode(page), 'play')
  assert.ok((await tick(page)) >= 28)
  assert.equal(await page.locator('#gateHint').isVisible(), true)
  assert.deepEqual((await actual(page)).runs, saved.runs)
  await page.close()
  const report = {
    key,
    viewport: [width, height],
    gpu,
    qr: 'Offline receipt matched both sizes',
    challenge: cn
      ? 'Hosted QR read from Chrome and exact prior verified on intercepted local origin'
      : 'Loopback hides unreachable URL and accepts valid challenge',
    incoming: 'Exact previous input',
    locked: true,
    comparison: '35 trails',
    first: [run.hits, run.knots, run.solo, run.relay],
    second: [second.hits, second.knots, second.solo, second.relay],
    png: dims,
    exportMs,
    bytes: png.length,
    delta: diff,
    audioPeak: +peak.toFixed(4),
    mutedPeak: +muted.toFixed(6)
  }
  reports.push(report)
  console.log(JSON.stringify(report))
}
async function measure(browser, soft) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  monitor(page)
  await page.goto(origin)
  await page.waitForSelector('[data-ready=true]')
  await sleep(500)
  const gpu = await renderer(page)
  if (soft) assert.match(gpu, /SwiftShader/i)
  await page.evaluate(() => {
    window.gaps = []
    window.sim = 0
    const collect = now => {
      if (document.body.dataset.mode === 'play') {
        if (window.sim) window.gaps.push(now - window.sim)
        window.sim = now
      }
      requestAnimationFrame(collect)
    }
    requestAnimationFrame(collect)
    for (const name of ['keydown', 'keyup'])
      document.addEventListener(name, () => {
        window.edge = Number(document.querySelector('#view').dataset.tick ?? 0)
      })
  })
  let held = false
  const f = initial(),
    wind = wake(trail(demoPilot())),
    gates = course()
  const started = performance.now()
  // Closed-loop controls at human-scale intervals. Scheduling jitter here is real.
  for (let n = 0; n < END - 30; n += 30) {
    if (n)
      await page.waitForFunction(t => Number(document.querySelector('#view').dataset.tick) >= t, n, {
        timeout: 5000
      })
    const tickNow = await tick(page)
    while (f.tick < tickNow) step(f, held, gates, wind, STANDARD)
    const g = gates[Math.min(f.gates, 8)]
    const goal =
      g.tick - f.tick >= 81 && !f.ready
        ? wind[Math.max(g.tick - 323, Math.min(g.tick - 81, f.tick + 24))]
        : g.y
    const next = f.y + 0.15 * f.v > goal
    if (next !== held) {
      if (next) await page.keyboard.down('Space')
      else await page.keyboard.up('Space')
      const i = await page.evaluate(() => window.edge)
      while (f.tick < i) step(f, held, gates, wind, STANDARD)
      held = next
    }
  }
  await page.waitForSelector('[data-mode=result]', { timeout: 5000 })
  const seconds = (performance.now() - started) / 1000
  await page.keyboard.up('Space')
  const a = await page.evaluate(() => window.gaps)
  const fps = (a.length * 1000) / a.reduce((s, n) => s + n)
  a.sort((x, y) => x - y)
  const r = (await actual(page)).runs[0]
  const check = fly(r.input, r.prior)[END]
  assert.equal(check.solo, r.solo)
  assert.equal(check.relay, r.relay)
  assert.ok(seconds >= 35 && seconds < 42)
  assert.ok(r.hits >= 7 && r.knots >= 2)
  const report = {
    gpu,
    seconds: +seconds.toFixed(3),
    frames: a.length,
    fps: +fps.toFixed(1),
    p95ms: +a[Math.floor(0.95 * a.length)].toFixed(1),
    hits: r.hits,
    knots: r.knots,
    solo: r.solo,
    relay: r.relay
  }
  console.log(JSON.stringify(report))
  reports.push(report)
  await page.close()
}

try {
  for (const soft of liveOnly ? [true, false] : [true]) {
    const browser = await chromium.launch({
      headless: true,
      executablePath,
      args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []
    })
    console.log('Chrome', browser.version())
    try {
      if (liveOnly) await measure(browser, soft)
      else
        for (const cn of [false, true])
          for (const mobile of [false, true]) {
            if (
              (args.includes('--en') && cn) ||
              (args.includes('--desk') && mobile) ||
              (args.includes('--zh') && !cn) ||
              (args.includes('--phone') && !mobile)
            )
              continue
            await verify(browser, mobile, cn)
          }
    } finally {
      await browser.close()
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS: 0 console errors, 0 page errors, 0 failed assets.')
  if (publishShots && !liveOnly) {
    assert.equal(reports.length, 4)
    const target = resolve('docs/snapshots/M4')
    mkdirSync(target, { recursive: true })
    const keep = shots.filter(name =>
      /^(desktop-en-(01|03|05|06|07|08|09|12|13|15|17|18)|desktop-zh-(08|09|13|15)|mobile-(en|zh)-(06|08|09|13|15))/.test(
        name
      )
    )
    for (const name of keep) copyFileSync(join(out, name), join(target, name))
    console.log('Reviewed', shots.length, 'views and 4 PNG exports. Saved', keep.length, 'key views.')
  }
} finally {
  writeFileSync(
    join(out, liveOnly ? 'live.json' : 'report.json'),
    JSON.stringify({ reports, errors }, null, 2)
  )
  if (errors.length) console.error(errors.slice(0, 3))
  await server.close()
}
