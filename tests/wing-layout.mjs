// Production site, installed Chrome, fixed paint clock and real keyboard events.
// Use a fresh origin for every viewport and language, with a passive second tab.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PNG } from 'pngjs'
import jsQR from 'jsqr'
import { SLOT } from '../src/archive.ts'
import { decodeChallenge, receipt } from '../src/ticket.ts'
import { takes, models, resultOf } from '../tools/wing-runs.mjs'
import { filmClock } from '../tools/film-clock.mjs'
import { clickAt, open, stage } from '../tools/stage.mjs'

const args = process.argv.slice(2)
const initial = args.includes('--baseline')
const capture = args.includes('--capture')
const folder = resolve('.tmp', initial ? 'm6-before' : 'm6-layout')
const report = { chrome: '', checks: [], errors: [], failures: [], qr: 0, canvasLabels: 0 }
const { errors, failures } = report
const { browser, url, close } = await stage()
report.chrome = browser.version()
mkdirSync(folder, { recursive: true })

// DOM ranges miss the labels painted into the game and export canvases.
function watchCanvasText() {
  window.labelAudit = { count: 0, errors: [] }
  for (const type of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
    const draw = type.prototype.fillText
    type.prototype.fillText = function (str, x, y, ...rest) {
      const m = this.measureText(str),
        t = this.getTransform()
      const a = t.transformPoint({ x: x - m.actualBoundingBoxLeft, y: y - m.actualBoundingBoxAscent })
      const b = t.transformPoint({ x: x + m.actualBoundingBoxRight, y: y + m.actualBoundingBoxDescent })
      window.labelAudit.count++
      if (
        Math.min(a.x, a.y, this.canvas.width - b.x, this.canvas.height - b.y) < -1 &&
        window.labelAudit.errors.length < 5
      )
        window.labelAudit.errors.push([str, a.x, a.y, b.x, b.y, this.canvas.width, this.canvas.height])
      return draw.call(this, str, x, y, ...rest)
    }
  }
}
function inspectText() {
  const seen = [],
    issues = [],
    scroll = new Set()
  const root = document.querySelector('dialog[open]') ?? document.body
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const near = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (
      !el ||
      !n.nodeValue.trim() ||
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
      el.closest('script,style,option,svg')
    )
      continue
    const range = document.createRange()
    range.selectNodeContents(n)
    for (const r of range.getClientRects()) {
      if (!r.width || !r.height) continue
      const name = (el.id || el.tagName) + ' ' + n.nodeValue.trim().slice(0, 48)
      let top = 0,
        bottom = innerHeight,
        left = 0,
        right = innerWidth
      for (let a = el; a; a = a.parentElement) {
        const style = getComputedStyle(a),
          box = a.getBoundingClientRect()
        if (style.overflowX !== 'visible') {
          left = Math.max(left, box.left)
          right = Math.min(right, box.right)
        }
        if (/^(auto|scroll)$/.test(style.overflowY) && a.scrollHeight > a.clientHeight + 1) {
          scroll.add(a.id || a.tagName)
          top = Math.min(top, box.top - a.scrollTop)
          bottom = Math.max(bottom, box.top + a.scrollHeight - a.scrollTop)
        } else if (style.overflowY === 'hidden' || style.overflowY === 'clip') {
          if (a !== document.body && a !== document.documentElement) {
            top = Math.max(top, box.top)
            bottom = Math.min(bottom, box.bottom)
          }
        }
      }
      const clip = Math.max(left - r.left, r.right - right, top - r.top, r.bottom - bottom)
      if (clip > 1.5) issues.push([name, 'clip', Math.round(clip)])
      for (const prior of seen) {
        const overlap = Math.min(r.bottom, prior.r.bottom) - Math.max(r.top, prior.r.top)
        if (near(r, prior.r) > 3 && overlap > 3 && prior.el !== el) issues.push([name, 'overlap', prior.name])
      }
      seen.push({ el, name, r })
    }
  }
  if (root === document.body) {
    const regions = [
      '#print',
      '#flightCard',
      '#inviteWing',
      '.actions',
      '#windSource',
      '#scores',
      'nav',
      'footer',
      '#meter',
      '#callout',
      '#chain',
      '#leg',
      '#progress',
      '.identity',
      '.invitation',
      '.launchPad',
      '.handoffTop'
    ]
    const visible = regions.flatMap(name => {
      const el = document.querySelector(name),
        r = el.getBoundingClientRect()
      return r.width && r.height && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
        ? [{ name, r }]
        : []
    })
    for (const [i, { name, r }] of visible.entries()) {
      for (const b of visible.slice(0, i)) {
        const overlap = Math.min(r.bottom, b.r.bottom) - Math.max(r.top, b.r.top)
        if (near(r, b.r) > 2 && overlap > 2) issues.push([name, 'covers', b.name, Math.round(overlap)])
      }
    }
    for (const button of root.querySelectorAll('button')) {
      if (
        !button.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        button.closest('#inspector')
      )
        continue
      const r = button.getBoundingClientRect()
      for (const d of [0.15, 0.5, 0.85]) {
        if (!button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * d))) {
          issues.push([button.id, 'occluded', d])
          break
        }
      }
    }
  }
  return { issues, text: seen.length, scroll: [...scroll] }
}
async function check(width, height, lang) {
  const key = lang + '-' + width,
    dir = join(folder, key)
  mkdirSync(dir, { recursive: true })
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: width < 480 ? 2 : 1,
    hasTouch: true,
    acceptDownloads: true,
    locale: 'en-US',
    timezoneId: 'Asia/Shanghai'
  })
  try {
    const page = await ctx.newPage(),
      wall = await ctx.newPage()
    let frame = 0
    await page.addInitScript(watchCanvasText)
    for (const tab of [page, wall])
      await tab.addInitScript(filmClock, { fps: 60, seconds: 256, stride: 12, cursor: false })
    await Promise.all([open(page, url, errors), open(wall, url + '?board=live', errors)])
    await page.bringToFront()
    const jump = async to => {
      assert.ok(to >= frame)
      frame = to
      await Promise.all([page, wall].map(p => p.evaluate(t => window.sampleTo(t), frame)))
    }
    const step = async (n = 8) => jump(frame + n)
    const click = async (selector, n = 14) => {
      await clickAt(page, selector)
      await step(n)
    }
    const text = selector => page.locator(selector).innerText()
    const langOf = tab => tab.evaluate(() => document.documentElement.lang)
    await step(62)
    assert.equal(await langOf(page), 'en')
    if (lang === 'zh') await click('#language')
    assert.equal(await langOf(wall), lang === 'zh' ? 'zh-CN' : 'en')
    const snap = async (name, tab = page) => {
      const metrics = await tab.evaluate(inspectText)
      assert.ok(metrics.text > 0, name + ' ' + key)
      if (metrics.issues.length) failures.push({ key, name, issues: metrics.issues })
      report.checks.push({ key, name, text: metrics.text, scroll: metrics.scroll })
      const path = join(dir, name + '.png')
      const png = await tab.screenshot({ path, timeout: 10000 })
      if (name.startsWith('qr-')) {
        const { width: w, height: h, data } = PNG.sync.read(png)
        const scanned = jsQR(new Uint8ClampedArray(data), w, h)?.data
        assert.ok(scanned, 'Unreadable rendered QR ' + key + ' ' + name)
        report.qr++
        return scanned
      }
    }
    const archive = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), SLOT)
    const next = async () => {
      const id = (await archive()).serial
      if (initial) {
        await page.locator('#next').evaluate(el => el.click())
        await step(32)
      } else await click('#next', 32)
      assert.equal(await page.getAttribute('body', 'data-mode'), 'handoff')
      assert.ok((await text('#partners')).startsWith('#' + String(id).padStart(3, '0')))
    }
    async function flight(index, inputs, shots = []) {
      const start = frame
      const events = inputs.edges.map((tick, i) => [
        tick,
        () => (i % 2 ? page.keyboard.up('Space') : page.keyboard.down('Space'))
      ])
      for (const [tick, name, validate] of shots)
        events.push([
          tick,
          async () => {
            assert.equal(+(await page.getAttribute('#view', 'data-tick')), tick, name)
            if (validate) await validate()
            await snap(name)
            if (name === 'clutch' || name === 'final-perfect') await snap('live-' + name, wall)
          }
        ])
      for (const [tick, act] of events.sort((a, b) => a[0] - b[0])) {
        await jump(start + tick / 2)
        await act()
      }
      await jump(start + 2160 + 58)
      assert.equal(await page.getAttribute('body', 'data-mode'), 'result')
      const r = (await archive()).runs[0]
      assert.deepEqual(r.input.edges, inputs.edges)
      assert.equal(r.partner, r.id - 1)
      if (index >= 0) assert.deepEqual(resultOf(r), resultOf(models[index].frames.at(-1)))
      return r
    }
    const label = (id, en, zh) => async () => assert.equal(await text(id), lang === 'en' ? en : zh)
    await snap('home')
    await flight(0, takes[0], [
      [186, 'aligned', label('#chargeLabel', 'Aligned · Release!', '对齐了 · 松手共振！')],
      [354, 'symmetry', label('#impact', 'Perfect Symmetry!', '完美对称共振！')],
      [1364, 'miss']
    ])
    await next()
    assert.match(
      await text('#handoffRule'),
      lang === 'en'
        ? /gold wing is now your blue wing/i
        : /上一棒画的金翼，现在就是你的蓝翼；沿着它画出你的金翼，两翼合蝶。/
    )
    assert.match(await text('#handoffAction'), lang === 'en' ? /8\/9.*03/ : /留下 8 处翼.*03/)
    await snap('handoff')
    await flight(1, takes[1], [
      [1110, 'stray'],
      [1358, 'clutch', label('#impact', 'Clutch Rescue!', '惊险补翼！')]
    ])
    await snap('rescue-result')
    await next()
    assert.match(
      await text('#handoffAction'),
      lang === 'en' ? /All 9 wings intact.*14,960/ : /9 处完整翼.*14,960/
    )
    await flight(2, takes[2], [
      [3910, 'last-wing'],
      [4066, 'final-perfect'],
      [4170, 'finale']
    ])
    await snap('result')
    const aspect = await page.locator('#print').evaluate(el => el.clientWidth / el.clientHeight)
    assert.ok(
      Math.abs(aspect - (width < 480 ? 0.76 : 1200 / 760)) < 0.012,
      'Poster distortion ' + key + ' ' + aspect
    )
    await snap('live', wall)
    if (capture && width === 1440) {
      const download = page.waitForEvent('download')
      await click('#export', 12)
      const poster = await download
      await poster.saveAs(join(dir, 'poster.png'))
      const bytes = readFileSync(join(dir, 'poster.png'))
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [3600, 2280])
    }
    const r = (await archive()).runs[0]
    await click('#qrTap')
    assert.equal(await snap('qr-card'), receipt(r))
    await click('#closeScan')
    await click('#switchCode')
    await snap('challenge')
    await click('#qrTap')
    const link = await snap('qr-challenge')
    assert.ok(link.startsWith(url + '#relay='))
    assert.deepEqual(decodeChallenge(link.split('#relay=')[1]).prior.edges, r.prior.edges)
    await click('#closeScan')
    await next()
    await flight(3, takes[3])
    await click('#boardButton', 48)
    await snap('board')
    assert.match(await text('#soloRows tr:first-child'), /#004/)
    assert.match(await text('#duoRows tr:first-child'), /#003/)
    await click('#closeBoard')
    await page.keyboard.press('Control+Alt+o')
    await step(32)
    await snap('operator')
    await click('#debugButton')
    await snap('inspector')
    await click('#trials summary')
    await snap('trials')
    assert.match(await text('#trialRows'), /4 \/ 4/)
    await page.keyboard.press('Escape')
    await step(52)
    await next()
    const zero = await flight(-1, { edges: [0, 4310] })
    assert.equal(zero.solo + zero.relay, 0)
    await snap('unranked')
    await next()
    await flight(-1, takes[3], [[406, 'saved', label('#impact', 'Wing Rescued!', '补翼成功！')]])
    const challenger = await ctx.newPage()
    await open(challenger, link, errors)
    await challenger.waitForSelector('#pitch')
    assert.match(await challenger.locator('#pitch').innerText(), /17,280/)
    await snap('challenge-home', challenger)
    const audit = await page.evaluate(() => window.labelAudit)
    if (audit.errors.length) failures.push({ key, name: 'canvas labels', issues: audit.errors })
    report.canvasLabels += audit.count
    console.log(key, 'complete', failures.filter(f => f.key === key).length, 'screens with warnings')
  } finally {
    await ctx.close()
  }
}
try {
  for (const [w, h] of [
    [320, 640],
    [390, 844],
    [1280, 720],
    [1440, 900]
  ]) {
    if (args.includes('--small') && w !== 320) continue
    for (const lang of args.includes('--small') ? ['en'] : ['en', 'zh']) await check(w, h, lang)
  }
  assert.deepEqual(errors, [])
  console.log('Checked', report.checks.length, 'screens. QR scans', report.qr, 'failures', failures.length)
  if (!initial) assert.equal(failures.length, 0, JSON.stringify(failures.slice(0, 3)))
  if (capture && !initial && report.qr === 16) {
    const dest = 'docs/snapshots/M6'
    mkdirSync(dest, { recursive: true })
    for (const lang of ['en', 'zh']) {
      for (const name of [
        'home',
        'aligned',
        'symmetry',
        'clutch',
        'finale',
        'result',
        'board',
        'live',
        'operator',
        'trials',
        'qr-card',
        'qr-challenge'
      ]) {
        copyFileSync(join(folder, lang + '-1440', name + '.png'), join(dest, lang + '-' + name + '.png'))
      }
      for (const name of ['home', 'saved', 'result'])
        copyFileSync(join(folder, lang + '-390', name + '.png'), join(dest, lang + '-phone-' + name + '.png'))
    }
  }
} finally {
  writeFileSync(join(folder, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  await close()
}
