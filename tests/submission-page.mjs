// Exercise the exact file the entrant will open. Never touch their clipboard.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { out } from '../tools/distribution.mjs'
import { watch } from '../tools/stage.mjs'

async function checkPlayer(page, dir, width, fromHeader, releaseRanges) {
  const link = page.locator(fromHeader ? 'header [data-film]' : '#assets [data-film][href$=".webm"]')
  assert.equal(await page.getAttribute('#film', 'src'), null)
  await link.click()
  await page.waitForFunction(() => {
    const film = document.querySelector('#film')
    return !film.paused && film.currentTime > 0.08
  })
  await page.click('#toggle-film')
  await page.waitForFunction(() => document.querySelector('#film').paused)
  assert.equal(await page.getAttribute('#save-film', 'href'), await link.getAttribute('href'))
  const movie = page.locator('#film')
  await page.click('#volume')
  assert.equal(await movie.evaluate(v => v.muted), true)
  await page.click('#volume')
  assert.equal(await movie.evaluate(v => v.muted), false)
  releaseRanges(await movie.evaluate(v => v.currentSrc))
  await page.locator('#scrub').fill('2.4')
  await page.waitForFunction(() => {
    const v = document.querySelector('#film')
    return !v.seeking && Math.abs(v.currentTime - 2.4) < 0.05
  })
  assert.ok(
    await page.evaluate(() => {
      const bar = document.querySelector('.transport')
      const bounds = bar.getBoundingClientRect()
      const picture = document.querySelector('#film').getBoundingClientRect()
      return (
        picture.bottom <= bounds.top + 1 &&
        bounds.bottom <= innerHeight + 1 &&
        bar.scrollWidth <= innerWidth &&
        picture.width <= innerWidth &&
        !document.querySelector('#film').controls &&
        document.querySelector('#film-error').hidden
      )
    })
  )
  if (width === 1440 || width === 320) await page.screenshot({ path: join(dir, 'player-' + width + '.png') })
  releaseRanges(await movie.evaluate(v => v.currentSrc))
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => Math.abs(document.querySelector('#film').currentTime - 7.4) < 0.05)
  if (width === 1440 && (await page.locator('#expand').isVisible())) {
    await page.click('#expand')
    await page.waitForFunction(() => document.fullscreenElement?.id === 'theatre')
    await page.click('#expand')
    await page.waitForFunction(() => !document.fullscreenElement)
  }
  await movie.click()
  await page.waitForFunction(() => !document.querySelector('#film').paused)
  releaseRanges(await movie.evaluate(v => v.currentSrc))
  if (fromHeader) await page.keyboard.press('Escape')
  else await page.click('#exit-film')
  await page.waitForFunction(() => !document.querySelector('#film').hasAttribute('src'))
  assert.equal(await link.evaluate(el => document.activeElement === el), true)
  assert.equal(await page.locator('#cinema').isVisible(), false)
}

export async function guide(root = out) {
  const dir = resolve('.tmp', 'm6-guide')
  mkdirSync(dir, { recursive: true })
  process.env.TEMP = process.env.TMP = process.env.TMPDIR = dir
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  })
  const report = { chrome: browser.version(), screens: [], errors: [], requests: [], links: [] }
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    // Seeking can replace an open range with a read at the WebM cue table.
    // Closing releases it. Only allow cancellation of the current local
    // request after the test explicitly asks for one of those actions.
    const media = new Set(),
      cancelled = new WeakSet()
    watch(page, report.errors, cancelled)
    const releaseRanges = src => {
      for (const r of media) if (r.url() === src && src.startsWith('file:')) cancelled.add(r)
    }
    page.on('requestfinished', r => media.delete(r))
    page.on('requestfailed', r => media.delete(r))
    page.on('request', r => {
      if (r.resourceType() === 'media') media.add(r)
      if (/^https?:/.test(r.url())) report.requests.push(r.url())
    })
    await page.context().setOffline(true)
    await page.addInitScript(() => {
      window.written = []
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async value => {
            if (window.deny) throw Error('No access')
            window.written.push(value)
          }
        }
      })
    })
    await page.goto(pathToFileURL(join(root, 'SKYLOOM_Submission.html')).href)
    const copy = page.locator('button.copy')
    const values = {
      WEB_URL: 'https://skyloom.pages.dev/project/?a=1&b=2',
      REPO_URL: 'https://github.com/local-example/skyloom',
      STORY_URL: 'https://github.com/local-example/skyloom/blob/main/docs/AI_SHOWCASE.md',
      VIDEO_URL: 'https://youtu.be/abcdefghijk'
    }
    assert.equal(await copy.count(), 19)
    assert.equal(await page.locator('.copy:disabled').count(), 5)
    assert.equal(await page.locator('header img').evaluate(img => img.naturalWidth), 1920)
    const contents = await page.locator('body').textContent()
    for (const phrase of [
      'Track 3',
      '$6,000',
      'GDC',
      '$2,000',
      '$1,000',
      'Best AI-Powered Workflow Story',
      '2027-02-04 07:00',
      '43/45',
      '0/45',
      '810',
      '62%',
      'PyCharm 2026.2.3'
    ])
      assert.ok(contents.includes(phrase), phrase)
    for (const id of Object.keys(values)) await page.fill('#' + id, 'javascript:void(0)')
    assert.equal(await page.locator('input[aria-invalid=true]').count(), 4)
    assert.equal(await page.locator('.copy:disabled').count(), 5)
    await page.click('#clear')
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [390, 844],
      [320, 640]
    ]) {
      await page.setViewportSize({ width, height })
      for (const id of ['fields', 'guide', 'story', 'assets']) {
        await page.locator('nav [data-view=' + id + ']').click()
        await page.locator('#' + id).waitFor({ state: 'visible' })
        if (id === 'assets') {
          const images = page.locator('.reels img')
          assert.equal(await images.count(), 3)
          for (const img of await images.all()) {
            await img.scrollIntoViewIfNeeded()
            assert.ok(
              await img.evaluate(async el => {
                await el.decode()
                return el.naturalWidth >= 512 && el.currentSrc.endsWith('.gif') && !!el.alt
              })
            )
          }
          const group = page.locator('.reels')
          const balanced = await group.evaluate(list => {
            const box = list.getBoundingClientRect()
            const frames = [...list.querySelectorAll('figure')].map(f => f.getBoundingClientRect())
            const last = frames.at(-1)
            return (
              last.top === frames[1].top ||
              (Math.abs(last.left + last.right - box.left - box.right) < 2 && last.width >= frames[0].width)
            )
          })
          assert.ok(balanced, 'Finale preview should be centered when it wraps to its own line')
          if (width === 1440) await group.screenshot({ path: join(dir, 'highlights.png') })
        }
        const overflow = await page.evaluate(() => {
          const bad = Array.from(
            document.querySelectorAll('main,article,pre,article h3,.paper,aside,button,nav,figure,figcaption')
          ).filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
          return [
            document.documentElement.scrollWidth - innerWidth,
            ...bad.map(e => e.tagName + ' ' + e.className)
          ]
        })
        assert.deepEqual(overflow, [0], width + ' ' + id + ' ' + JSON.stringify(overflow))
        await page.evaluate(() => scrollTo(0, 0))
        if (id === 'fields' || width === 320)
          await page.screenshot({ path: join(dir, id + '-' + width + '.png') })
        report.screens.push([width, height, id])
      }
      await checkPlayer(page, dir, width, width === 1440 || width === 390, releaseRanges)
    }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('.reels img')).every(
        img => img.currentSrc.endsWith('.png') && img.naturalWidth >= 512
      )
    )
    await page.locator('nav [data-view=fields]').click()
    for (const [key, v] of Object.entries(values)) await page.fill('#' + key, v)
    assert.equal(await page.locator('.copy:disabled').count(), 0)
    const text = await page.locator('#fields code').allTextContents()
    assert.ok(!text.join(' ').includes('{{'))
    for (const link of Object.values(values)) assert.ok(text.includes(link))
    assert.ok(text.at(-1).includes(values.WEB_URL) && text.at(-1).includes(values.STORY_URL))
    for (let i = 0; i < 19; i++) await copy.nth(i).click()
    assert.deepEqual(await page.evaluate(() => window.written), text)
    await page.evaluate(() => {
      window.deny = true
    })
    await copy.first().click()
    assert.equal(await page.evaluate(() => getSelection().toString()), text[0])
    await page.fill('#WEB_URL', 'http://127.0.0.1:4444')
    assert.equal(await page.locator('.copy:disabled').count(), 2)
    await page.fill('#WEB_URL', values.WEB_URL)
    report.links = await page
      .locator('a')
      .evaluateAll(nodes => nodes.map(a => a.getAttribute('href')).filter(h => !h.startsWith('https://')))
    await page.reload()
    assert.ok(await page.locator('input[type=url]').evaluateAll(nodes => nodes.every(i => i.value === '')))
    assert.equal(await page.locator('.copy:disabled').count(), 5)
    assert.deepEqual(report.requests, [])
    assert.deepEqual(report.errors, [])
    console.log(
      report.screens.length,
      'guide views, 19 offline clipboard stubs, manual fallback, clear, reload and URL checks passed'
    )
    return report
  } finally {
    writeFileSync(join(dir, 'guide.json'), JSON.stringify(report, null, 2) + '\n')
    await browser.close()
  }
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await guide()
