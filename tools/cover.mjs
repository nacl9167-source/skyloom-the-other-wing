import { createServer } from 'vite'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { readSky } from '../tests/screen.mjs'
export async function covers(browser, folder) {
  const source = await createServer({
    configFile: false,
    envFile: false,
    publicDir: false,
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 4671, hmr: false, watch: null, open: false }
  })
  await source.listen()
  const messages = []
  try {
    for (const [width, height, name] of [
      [1920, 1080, 'Cover'],
      [1440, 960, 'Devpost']
    ]) {
      const cover = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
      cover.on('pageerror', e => messages.push(e.message))
      cover.on('console', msg => {
        if (msg.type() === 'error') messages.push(msg.text())
      })
      await cover.goto(source.resolvedUrls.local[0] + 'tools/cover.html')
      await cover.waitForSelector('[data-ready=true]', { timeout: 8000 })
      const png = await cover.screenshot({ path: join(folder, 'SKYLOOM_' + name + '.png') })
      const actual = readSky(png)
      assert.deepEqual([actual.width, actual.height], [width, height])
      assert.ok(actual.mean > 120 && png.length < 5000000)
      assert.deepEqual(messages, [])
      await cover.close()
    }
  } finally {
    await source.close()
  }
}
