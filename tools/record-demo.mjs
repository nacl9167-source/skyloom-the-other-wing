// Render the built site in installed Chrome. One session, four real sets of
// input edges, an independent live subscriber and a frame-locked edit.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statfsSync,
  writeFileSync
} from 'node:fs'
import { resolve, join } from 'node:path'
import { covers } from './cover.mjs'
import { filmClock } from './film-clock.mjs'
import { at, cutList, cues, frame, fps, seconds, sourceSeconds, subtitles } from './film-plan.mjs'
import { soundtrack, rate } from './film-score.mjs'
import { models, takes, resultOf, demo } from './wing-runs.mjs'
import { stage, watch } from './stage.mjs'
import { SLOT } from '../src/archive.ts'
import { HZ } from '../src/physics.ts'
import { readSky } from '../tests/screen.mjs'

const args = process.argv.slice(2)
const rehearse = args.includes('--rehearse')
const folder = resolve('.tmp', rehearse ? 'm6-rehearsal' : 'm6-film')
const frames = join(folder, 'frames')
const manifest = join(folder, 'capture.json')
const sourceAudio = join(folder, 'original.f32')
const picture = n => join(frames, String(n).padStart(6, '0') + '.png')
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const siteDigest = () => digest(readFileSync('dist/index.html'))
const planDigest = () => digest(JSON.stringify([at, cutList, cues, takes]))
const total = frame(seconds)
mkdirSync(frames, { recursive: true })

function evidence() {
  const { c, c2 } = json('docs/evidence/M6/fairness.json')
  const booth = json('docs/evidence/M6/booth.json')
  const trials = g =>
    g.pairs.rows.map(line => {
      const [, , , team, held] = line.split(',').map(Number)
      return held > team
    })
  const before = trials(c),
    after = trials(c2)
  const fixed = c2.fixed.runs + c2.extra.runs
  const ranked = c2.fixed.soloEntries + c2.fixed.duoEntries + c2.extra.soloEntries + c2.extra.duoEntries
  assert.deepEqual(
    [before.length, before.filter(Boolean).length, after.length, after.filter(Boolean).length, fixed, ranked],
    [45, 43, 45, 0, 810, 0]
  )
  assert.deepEqual(
    [booth.flights, booth.gateEvents, booth.spectatorWrites, booth.errors, booth.offline],
    [100, 900, 0, [], true]
  )
  return { before, after, blind: ranked + ' / ' + fixed, flights: booth.flights, gates: booth.gateEvents }
}

async function capture() {
  const start = performance.now()
  const space = statfsSync(folder)
  if (!rehearse)
    assert.ok(space.bavail * space.bsize > 24 * 1024 ** 3, 'Insufficient space for lossless source')
  const { browser, url, close } = await stage({ port: 4629, film: true })
  const errors = [],
    events = [],
    runs = [],
    hashes = []
  const meta = {
    complete: false,
    rehearsal: rehearse,
    chrome: browser.version(),
    build: siteDigest(),
    plan: planDigest(),
    viewport: [1280, 720],
    dpr: 1.5,
    fps,
    seconds,
    sourceSeconds,
    cutList,
    events,
    runs,
    errors
  }
  writeFileSync(manifest, JSON.stringify(meta))
  try {
    await covers(browser, folder)
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1.5,
      locale: 'en-US',
      timezoneId: 'Asia/Shanghai',
      acceptDownloads: true
    })
    await context.addInitScript(filmClock, { fps, seconds: sourceSeconds, stride: rehearse ? 4 : 1 })
    const page = await context.newPage()
    watch(page, errors)
    const reel = url + 'film-frame.html'
    writeFileSync(sourceAudio, Buffer.alloc(0))
    await page.exposeFunction('receivePCM', data => appendFileSync(sourceAudio, Buffer.from(data, 'base64')))
    await page.goto(reel)
    const game = page.frames().find(tab => tab.name() === 'game')
    const wall = page.frames().find(tab => tab.name() === 'wall')
    assert.ok(game && wall)
    for (const tab of [game, wall]) {
      await tab.waitForFunction(() => document.body.dataset.ready === 'true', null, { polling: 50 })
      await tab.evaluate(() => document.fonts.ready.then(() => true))
      assert.equal(await tab.locator('html').getAttribute('lang'), 'en')
    }
    await page.evaluate(info => window.proof(info), evidence())
    const art = async (name, file) =>
      page.evaluate(([key, data]) => window.loadArt(key, data), [name, readFileSync(file).toString('base64')])
    await art('cover', join(folder, 'SKYLOOM_Cover.png'))
    await context.setOffline(true)
    assert.equal(await game.evaluate(() => navigator.onLine), false)
    await page.evaluate(() => window.frames.game.focus())
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      screenWidth: 1280,
      screenHeight: 720,
      deviceScaleFactor: 1.5,
      mobile: false
    })
    const grab = async () =>
      Buffer.from(
        (
          await cdp.send('Page.captureScreenshot', {
            format: 'png',
            fromSurface: true,
            optimizeForSpeed: true
          })
        ).data,
        'base64'
      )
    const timings = new Map()
    function on(n, fn) {
      if (!timings.has(n)) timings.set(n, [])
      timings.get(n).push(fn)
    }
    const when = (s, fn) => on(frame(s), fn)
    const read = selector => game.locator(selector).innerText()
    const check = (t, selector, expected) =>
      when(t, async () => {
        const actual = await read(selector)
        if (typeof expected === 'string') assert.equal(actual, expected, selector + ' at ' + t)
        else assert.match(actual, expected)
        events.push([t, selector, actual])
      })
    let pointer
    function click(t, selector, duration = 0.41) {
      const length = frame(duration)
      let from, dest
      for (let j = 0; j <= length; j++)
        on(frame(t) - length + j, async () => {
          if (!j) {
            const b = await game.locator(selector).boundingBox()
            assert.ok(b, selector)
            dest = [b.x + b.width / 2, b.y + b.height / 2]
            from = pointer ?? [dest[0] + 80, dest[1] + 35]
          }
          const k = 0.5 - 0.5 * Math.cos(Math.min(1, j / (length - 5)) * Math.PI)
          pointer = from.map((v, i) => v + (dest[i] - v) * k)
          await page.mouse.move(...pointer)
          if (j === length - 5) {
            assert.ok(
              await game
                .locator(selector)
                .evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), pointer),
              selector + ' pointer down'
            )
            await page.mouse.down()
          }
          if (j === length) await page.mouse.up()
        })
    }
    for (const [i, begin] of at.starts.entries()) {
      for (const [j, tick] of takes[i].edges.entries()) {
        on(frame(begin) + (tick * fps) / HZ, async () => {
          if (j)
            assert.equal(
              Number(await game.locator('#view').getAttribute('data-tick')),
              tick,
              'Drift at key edge'
            )
          await page.keyboard[j % 2 ? 'up' : 'down']('Space')
        })
      }
      when(begin + 36.18, async () => {
        assert.equal(await game.locator('body').getAttribute('data-mode'), 'result')
        const record = await game.evaluate(key => JSON.parse(localStorage.getItem(key)).runs[0], SLOT)
        assert.deepEqual(record.input.edges, takes[i].edges)
        assert.deepEqual(record.prior.edges, i ? takes[i - 1].edges : demo.edges)
        assert.deepEqual([record.id, record.partner], [i + 1, i])
        const scores = resultOf(record)
        assert.deepEqual(scores, resultOf(models[i].frames.at(-1)))
        runs.push({ id: record.id, partner: record.partner, edges: record.input.edges, scores })
        console.log('Pilot', record.id, scores.join(' / '))
      })
    }
    for (const t of at.handoffs) click(t, '#next')
    check(6.55, '#chargeLabel', 'Aligned · Release!')
    check(7.93, '#impact', 'Perfect Symmetry!')
    check(16.43, '#impact', 'Too far!')
    check(44, '#handoffAction', /03/)
    check(57.33, '#impact', 'Clutch Rescue!')
    check(57.33, '#bonus', /Streak saved/)
    check(85, '#partners', '#002 × #003')
    check(90.5, '#relay', '480')
    check(121.45, '#impact', 'Perfect Symmetry!')
    check(124.4, '#total', '25,960')
    check(144.91, '#solo', '390')
    check(180.24, '#soloRows tr:first-child', /#004/)
    check(180.24, '#duoRows tr:first-child', /#002 × #003/)
    check(187, '#trialRows', /4 \/ 4/)
    when(62.38, async () => {
      const text = await wall.locator('#castRelay').innerText()
      assert.equal(text, '2,000')
      events.push([62.38, 'wall', text])
    })
    when(82.3, async () => {
      const text = await wall.locator('#castGate').innerText()
      assert.equal(text, 'New duo record!')
      events.push([82.3, 'wall', text])
    })
    let download
    when(at.download - 0.56, () => {
      download = page.waitForEvent('download', { timeout: 30000 })
    })
    click(at.download, '#export')
    when(at.download + 0.32, async () => {
      const file = join(folder, 'downloaded-poster.png')
      await (await download).saveAs(file)
      const bytes = readFileSync(file)
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [3600, 2280])
      meta.poster = digest(bytes)
      await art('poster', file)
    })
    for (const [t, id] of [
      [at.card, '#qrTap'],
      [at.challenge, '#switchCode'],
      [at.link, '#qrTap'],
      [at.board, '#boardButton'],
      [at.inspector, '#debugButton'],
      [at.stats, '#trials summary']
    ])
      click(t, id, 0.34)
    for (const t of [at.closeCard, at.closeLink, at.closeBoard]) {
      when(t, () => page.keyboard.press('Escape'))
      when(t + 0.15, async () =>
        assert.equal(await game.locator('dialog[open]').count(), 0, 'Dismiss at ' + t)
      )
    }
    check(133.22, '#codeTitle', /SAME-WING CHALLENGE/i)
    check(130, '#scanLabel', /OFFLINE SCORE CARD/i)
    check(135, '#scanLabel', /SAME-WING CHALLENGE/i)
    when(at.operator, () => page.keyboard.press('Control+Alt+o'))
    const samples = new Map()
    const preview = new Set(
      [
        0.12, 1.05, 2.1, 2.4, 3.1, 5, 8, 12.46, 13.86, 16, 17.46, 21.66, 24.55, 29.12, 31.55, 35.1, 36.31, 39,
        42.41, 43.86, 45, 49.2, 51.3, 54.41, 55.19, 55.88, 58.31, 59.23, 62, 66.3, 69, 71, 74.73, 77, 79.8,
        83, 87.6, 90
      ].map(frame)
    )
    for (const [s, e] of cues) preview.add(frame((s + e) / 2))
    for (const cut of cutList) {
      if (cut.view === 'split' || cut.view === 'wall')
        on(cut.source + cut.length, () =>
          page.evaluate(() => {
            document.body.dataset.view = 'game'
            for (const panel of [window.frames.game, window.frames.wall])
              panel.dispatchEvent(new panel.Event('resize'))
          })
        )
      for (let j = 0; j < cut.length; j++) {
        const n = cut.start + j
        if (rehearse && j !== 0 && j !== cut.length - 1 && !preview.has(n)) continue
        const f = cut.source + j
        assert.ok(!samples.has(f), 'Duplicate source frame ' + f)
        samples.set(f, {
          n,
          view: cut.view,
          part: j / cut.length,
          first: j === 0,
          cue: cues.find(([a, b]) => n >= frame(a) && n < frame(b)),
          total
        })
      }
    }
    const timeline = [...new Set([0, ...timings.keys(), ...samples.keys(), frame(sourceSeconds) - 1])].sort(
      (a, b) => a - b
    )
    let count = 0
    for (const f of timeline) {
      const sample = samples.get(f)
      assert.ok(Number.isInteger(f))
      await page.evaluate(
        ([f, sample]) => {
          if (sample) {
            window.slate(sample)
            if (sample.first) {
              for (const panel of [window.frames.game, window.frames.wall])
                panel.dispatchEvent(new panel.Event('resize'))
            }
          }
          window.frames.game.sampleTo(f)
          window.frames.wall.sampleTo(f)
        },
        [f, sample]
      )
      for (const action of timings.get(f) ?? []) await action()
      if (!sample) continue
      if (sample.first) await grab()
      const bytes = await grab()
      assert.equal(bytes.readUInt32BE(16), 1920)
      assert.equal(bytes.readUInt32BE(20), 1080)
      assert.ok(bytes.length > 10000)
      if (rehearse || sample.first) {
        const sky = readSky(bytes)
        assert.ok(sky.mean > 50 && sky.contrast > 40, 'Blank shot at ' + sample.n + ' ' + JSON.stringify(sky))
      }
      const id = sample.n
      writeFileSync(picture(id), bytes)
      hashes[id] = digest(bytes)
      count++
      if (!rehearse && count % 300 === 0)
        console.log(count, '/', total, 'frames in', Math.round((performance.now() - start) / 1000), 's')
      if (errors.length) throw Error(JSON.stringify(errors))
    }
    assert.equal(count, samples.size)
    if (!rehearse) {
      assert.equal(count, total)
      assert.ok(Array.from(hashes).every(Boolean))
      writeFileSync(join(folder, 'frame-sha256.txt'), hashes.join('\n') + '\n')
      meta.hashes = digest(readFileSync(join(folder, 'frame-sha256.txt')))
    }
    assert.equal(runs.length, 4)
    meta.frames = count
    const length = await game.evaluate(() => window.finishAudio())
    const source = readFileSync(sourceAudio)
    assert.equal(length, sourceSeconds * rate)
    assert.equal(source.length, length * 4)
    const mix = soundtrack(source)
    assert.equal(mix.length, seconds * rate * 2 * 4)
    writeFileSync(join(folder, 'mix.f32'), mix)
    meta.audio = { source: digest(source), mix: digest(mix), sampleRate: rate, samples: mix.length / 8 }
    assert.deepEqual(errors, [])
    assert.equal(meta.build, siteDigest(), 'Build changed during capture')
    meta.wallSeconds = +((performance.now() - start) / 1000).toFixed(2)
    meta.complete = true
    console.log(
      count,
      'compositor frames, four pilots,',
      length,
      'original samples,',
      meta.wallSeconds,
      'seconds'
    )
  } finally {
    writeFileSync(manifest, JSON.stringify(meta, null, 2) + '\n')
    await close()
  }
}
if (!args.includes('--encode')) await capture()
if (!rehearse && !args.includes('--capture-only')) {
  const meta = json(manifest)
  assert.ok(meta.complete && !meta.rehearsal && meta.frames === total && meta.fps === fps)
  assert.equal(meta.plan, planDigest())
  assert.equal(meta.build, siteDigest())
  assert.ok(existsSync(picture(total - 1)))
  const { encode } = await import('./encode-demo.mjs')
  await encode(folder)
  mkdirSync('deliverables', { recursive: true })
  for (const id of ['Cover.png', 'Devpost.png', 'Demo.mp4', 'Demo.webm']) {
    const name = 'SKYLOOM_' + id
    copyFileSync(join(folder, name), join('deliverables', name))
  }
  copyFileSync(join(folder, 'downloaded-poster.png'), 'deliverables/SKYLOOM_Poster.png')
  writeFileSync('deliverables/SKYLOOM_Demo.srt', subtitles())
  console.log('Delivery ready')
}
