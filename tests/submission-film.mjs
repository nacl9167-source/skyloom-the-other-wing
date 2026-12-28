// Exercise the two links in the local handoff with networking disabled.
// Keep the release playback flags, but use its actual player with audio enabled.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { hash, out } from '../tools/distribution.mjs'

const dir = resolve('.tmp/m6-screening')
mkdirSync(dir, { recursive: true })
process.env.TMP = process.env.TEMP = process.env.TMPDIR = dir
const { chromium } = await import('playwright')
const film = JSON.parse(readFileSync('docs/evidence/M6/video.json'))
const html = resolve(out, 'SKYLOOM_Submission.html')
const brief = process.argv.includes('--brief')
const args = film.streams.mp4.playback.args
const report = { guide: hash(readFileSync(html)), args, views: [], remoteRequests: 0, errors: [] }
for (const ext of ['mp4', 'webm']) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args
  })
  try {
    const file = 'SKYLOOM_Demo.' + ext
    const sha256 = hash(readFileSync(resolve(out, file)))
    assert.equal(sha256, film.files[file])
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, offline: true })
    ctx.on('request', r => {
      if (/^https?:/.test(r.url())) report.remoteRequests++
    })
    const page = await ctx.newPage()
    page.on('pageerror', err => report.errors.push(err.message))
    await page.goto(pathToFileURL(html).href)
    if (ext === 'webm') await page.click('nav [data-view=assets]')
    await page.evaluate(brief => {
      window.screening = new Promise((ok, fail) => {
        const v = document.querySelector('#film')
        let begin = 0,
          last = 0
        const waiting = [],
          drops = []
        const timer = setTimeout(() => fail(Error('Movie timeout')), brief ? 30000 : 120000)
        v.onwaiting = () => {
          if (v.currentTime > 0.05) waiting.push(v.currentTime)
        }
        v.addEventListener('playing', () => {
          if (!begin) begin = performance.now()
        })
        function measure() {
          const q = v.getVideoPlaybackQuality()
          if (last !== q.droppedVideoFrames) {
            drops.push([+v.currentTime.toFixed(3), q.droppedVideoFrames - last])
            last = q.droppedVideoFrames
          }
          return q
        }
        function end() {
          clearTimeout(timer)
          const q = measure()
          ok({
            rate: v.playbackRate,
            width: v.videoWidth,
            height: v.videoHeight,
            elementMuted: v.muted,
            duration: v.duration,
            frames: q.totalVideoFrames,
            dropped: q.droppedVideoFrames,
            drops,
            waiting,
            elapsed: +((performance.now() - begin) / 1000).toFixed(3)
          })
        }
        v.addEventListener('timeupdate', () => {
          measure()
          if (brief && v.currentTime >= 15) end()
        })
        v.addEventListener('ended', end)
        v.addEventListener('error', () => fail(Error('Unable to load film')))
      })
    }, brief)
    await page.click(ext === 'mp4' ? 'header [data-film]' : '#assets [data-film][href$=".webm"]')
    assert.equal(await page.getAttribute('#save-film', 'href'), file)
    assert.equal(ctx.pages().length, 1)
    console.log('Offline screening started', ext)
    const run = await page.evaluate(() => window.screening)
    console.log(ext, JSON.stringify(run).slice(0, 350))
    report.views.push({ file, sha256, chrome: browser.version(), run })
    await page.click('#exit-film')
    await page.waitForFunction(() => !document.querySelector('#film').hasAttribute('src'))
  } finally {
    writeFileSync(resolve(dir, brief ? 'brief.json' : 'report.json'), JSON.stringify(report, null, 2) + '\n')
    await browser.close()
  }
}
assert.equal(report.remoteRequests, 0)
assert.deepEqual(report.errors, [])
for (const { run } of report.views) {
  assert.deepEqual(
    [run.width, run.height, run.rate, run.elementMuted, run.waiting],
    [1920, 1080, 1, false, []]
  )
  if (!brief) {
    assert.equal(run.frames, 5550)
    assert.ok(Math.abs(run.elapsed - 92.5) < 1)
  }
  assert.equal(run.dropped, 0)
}
