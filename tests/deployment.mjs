// Start from the exact web archive (root and nested URL) and the standalone
// file. No installed dev server, CDN, stored scores or injected game state.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'
import { PNG } from 'pngjs'
import jsQR from 'jsqr'
import { file, out, hash, siteFiles, offline } from '../tools/distribution.mjs'
import { clickAt, open } from '../tools/stage.mjs'
import { filmClock } from '../tools/film-clock.mjs'
import { models, takes, resultOf } from '../tools/wing-runs.mjs'
import { SLOT } from '../src/archive.ts'
import { receipt, decodeChallenge } from '../src/ticket.ts'
import { readSky } from './screen.mjs'

const tmp = resolve('.tmp/m6-deploy')
mkdirSync(tmp, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = tmp
const { chromium } = await import('playwright')
export async function deployment() {
  const web = file(join(out, 'SKYLOOM_Web.zip'))
  const single = join(out, 'SKYLOOM_Offline.html')
  const offlineBytes = file(single)
  const zip = unzipSync(web)
  const original = siteFiles()
  assert.deepEqual(Object.keys(zip).sort(), Object.keys(original).sort())
  for (const [name, data] of Object.entries(zip)) assert.equal(hash(data), hash(original[name]))
  assert.ok(offlineBytes.equals(offline(original)))
  const errors = []
  const result = {
    zip: hash(web),
    offline: hash(offlineBytes),
    files: Object.keys(zip).length,
    chrome: '',
    runs: [],
    errors
  }
  const types = {
    html: 'text/html; charset=utf-8',
    css: 'text/css',
    js: 'text/javascript',
    png: 'image/png',
    svg: 'image/svg+xml',
    txt: 'text/plain'
  }
  const server = createServer((req, res) => {
    const path =
      new URL(req.url, 'http://localhost').pathname.replace(/^\/(?:skyloom\/)?/, '') || 'index.html'
    if (!Object.hasOwn(zip, path)) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': types[path.split('.').at(-1)] })
    res.end(zip[path])
  })
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: [
      '--host-resolver-rules=MAP skyloom.test 127.0.0.1',
      '--no-proxy-server',
      '--disable-background-networking'
    ]
  })
  try {
    result.chrome = browser.version()
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    const base = 'http://skyloom.test:' + server.address().port + '/'
    for (const [kind, url] of [
      ['file', pathToFileURL(single).href],
      ['root', base],
      ['subpath', base + 'skyloom/']
    ]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' })
      const game = await ctx.newPage(),
        wall = await ctx.newPage()
      const requests = []
      for (const p of [game, wall]) {
        await p.addInitScript(filmClock, { fps: 60, seconds: 100, stride: 10, cursor: false })
        p.on('request', r => {
          if (r.url().startsWith('http')) requests.push(r.url())
        })
      }
      if (kind === 'file') await ctx.setOffline(true)
      await Promise.all([open(game, url, errors), open(wall, url + '?board=live', errors)])
      await ctx.setOffline(true)
      assert.equal(await game.evaluate(() => navigator.onLine), false)
      assert.equal(await game.locator('html').getAttribute('lang'), 'en')
      const sample = async n => Promise.all([game, wall].map(p => p.evaluate(t => window.sampleTo(t), n)))
      await sample(60)
      const sky = readSky(await game.screenshot())
      assert.ok(sky.sky > 25 && sky.contrast > 70)
      let t = 60
      const run = { kind, networkRequests: requests.length, sky: sky.sky, scores: [], qr: [] }
      result.runs.push(run)
      if (kind === 'file') assert.equal(requests.length, 0)
      else assert.ok(requests.length >= 7 && requests.every(r => r.startsWith(url)))
      for (const i of [0, 1]) {
        if (i) {
          await clickAt(game, '#next')
          await sample((t += 30))
          assert.equal(await game.locator('#partners').innerText(), '#001 × #002')
        }
        for (const [j, edge] of takes[i].edges.entries()) {
          await sample(t + edge / 2)
          if (!i) await game.keyboard[j % 2 ? 'up' : 'down']('Space')
          else {
            if (!j) await game.mouse.move(780, 340)
            await game.mouse[j % 2 ? 'up' : 'down']()
          }
        }
        await sample((t += 2220))
        const r = await game.evaluate(key => JSON.parse(localStorage.getItem(key)).runs[0], SLOT)
        assert.deepEqual(r.input.edges, takes[i].edges)
        assert.deepEqual(resultOf(r), resultOf(models[i].frames.at(-1)))
        run.scores.push([r.id, r.partner, r.solo, r.relay])
        await wall.waitForFunction(
          target => document.querySelector('#castRelay').innerText === target,
          r.relay.toLocaleString('en-US'),
          { polling: 50, timeout: 4500 }
        )
        assert.equal(await wall.locator('#castPair').innerText(), i ? '#001 × #002' : 'DEMO × #001')
      }
      const r = await game.evaluate(key => JSON.parse(localStorage.getItem(key)).runs[0], SLOT)
      const scan = async () => {
        await clickAt(game, '#qrTap')
        await sample((t += 30))
        const png = PNG.sync.read(await game.screenshot())
        const payload = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data
        assert.ok(payload, 'QR scan failed ' + kind)
        await clickAt(game, '#closeScan')
        await sample((t += 8))
        return payload
      }
      assert.equal(await scan(), receipt(r))
      run.qr.push('text')
      if (kind === 'file') assert.equal(await game.locator('#switchCode').isVisible(), false)
      else {
        await clickAt(game, '#switchCode')
        await sample((t += 12))
        const link = await scan()
        assert.ok(link.startsWith(url + '#relay='))
        const challenge = decodeChallenge(link.split('#relay=')[1])
        assert.deepEqual(challenge.prior, r.prior)
        assert.equal(challenge.relay, r.relay)
        run.qr.push('same wing')
      }
      await clickAt(game, '#language')
      await sample((t += 16))
      assert.equal(await game.locator('html').getAttribute('lang'), 'zh-CN')
      await wall.waitForFunction(() => document.documentElement.lang === 'zh-CN', null, {
        polling: 50,
        timeout: 4000
      })
      run.wall = true
      assert.deepEqual(errors, [])
      await ctx.close()
      console.log(kind, 'offline handoff, wall, QR, language OK')
    }
    return result
  } finally {
    writeFileSync(join(tmp, 'deployment.json'), JSON.stringify(result, null, 2) + '\n')
    await browser.close()
    server.close()
  }
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await deployment()
