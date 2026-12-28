// A test-only host maps to the local preview so Chrome can also exercise
// challenge links, which the app suppresses on file: and loopback URLs.
import { resolve } from 'node:path'
import { mkdirSync, readFileSync } from 'node:fs'
import { preview } from 'vite'

export async function stage({ root = process.cwd(), port = 4931, host = 'skyloom.test', film = false } = {}) {
  const tmp = resolve('.tmp', 'browser')
  mkdirSync(tmp, { recursive: true })
  process.env.TEMP = process.env.TMP = process.env.TMPDIR = tmp
  const { chromium } = await import('playwright')
  const server = await preview({
    root,
    configFile: false,
    envFile: false,
    plugins: film
      ? [
          {
            name: 'skyloom-local-film',
            configurePreviewServer(server) {
              const html = readFileSync('tools/film-frame.html')
              server.middlewares.use('/film-frame.html', (_req, res) => {
                res.setHeader('Content-Type', 'text/html; charset=utf-8')
                res.end(html)
              })
            }
          }
        ]
      : [],
    preview: { host: '127.0.0.1', allowedHosts: [host], port, open: false }
  })
  const url = server.resolvedUrls.local[0].replace('127.0.0.1', host)
  try {
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      headless: true,
      args: [
        '--host-resolver-rules=MAP ' + host + ' 127.0.0.1',
        '--no-proxy-server',
        '--force-color-profile=srgb',
        '--disable-background-networking'
      ]
    })
    return {
      browser,
      url,
      close: async () => {
        await browser.close()
        await server.close()
      }
    }
  } catch (err) {
    await server.close()
    throw err
  }
}

export function watch(page, errors, cancelled) {
  page.setDefaultTimeout(12000)
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', r => {
    if (cancelled?.has(r) && r.failure()?.errorText === 'net::ERR_ABORTED') return
    errors.push('Failed asset ' + r.url().split('/').at(-1))
  })
  page.on('response', r => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url().split('/').at(-1))
  })
}
export async function open(page, url, errors) {
  watch(page, errors)
  await page.goto(url)
  await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { polling: 50 })
  await page.evaluate(() => document.fonts.ready.then(() => true))
}

export async function clickAt(page, selector) {
  const button = page.locator(selector)
  await button.evaluate(el => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
  const b = await button.boundingBox()
  if (!b) throw Error(selector + ' is hidden')
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
}
