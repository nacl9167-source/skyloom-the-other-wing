// Optional in-person observation. No game edits, account, remote calls or persistent player profile.
// Start this only with the players' consent. The report contains timings and outcomes only.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { SLOT } from '../src/archive.ts'
import { loom, demoWing } from '../src/stitch.ts'
import { filmClock } from './film-clock.mjs'

const check = process.argv.includes('--check')
const folder = resolve(check ? '.tmp/pair-check' : 'work/pair-trials')
mkdirSync(folder, { recursive: true })
const file = resolve(folder, 'trial-' + Date.now() + '.txt')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: check
})
const page = await browser.newPage({ viewport: check ? { width: 960, height: 640 } : null })
const rows = []
const time = ms => (ms == null ? '—' : (ms / 1000).toFixed(2) + ' 秒')
function save(row) {
  rows[row.id - 1] = row
  const text = [
    check ? '自动化自测，非真人数据' : 'SKYLOOM 现场观察记录（仅本机）',
    '首页或交棒页出现即开始计时。换人、切到后台或暂停的时间也算在内。每次重新开局单列。',
    '到达结算仅表示计时结束。是否坚持玩完、有无口头帮助、是否愿意再来一局，请由现场观察者另记。',
    ...rows.map(r =>
      [
        '',
        '第 ' + r.id + ' 次开局  ' + r.from,
        '开始操作 ' +
          time(r.input) +
          '    首次合蝶 ' +
          time(r.fold) +
          '    前 10 秒合蝶 ' +
          (r.fold == null ? (r.status === '已到结算' ? '否' : '未观察到') : r.fold <= 10000 ? '是' : '否'),
        r.status + (r.summary ? '    ' + r.summary : '')
      ].join('\r\n')
    )
  ].join('\r\n')
  writeFileSync(file, '\ufeff' + text)
}
try {
  await page.context().setOffline(true)
  await page.exposeFunction('reportRound', (r, record) => {
    if (record) {
      const s = loom(record).stitches
      const n = key => s.filter(a => a.miss === key).length
      r.summary =
        '合蝶 ' +
        record.knots +
        '/9    早松 ' +
        n('early') +
        '    晚松 ' +
        n('late') +
        '    未按 ' +
        n('idle') +
        '    空圈 ' +
        n('empty') +
        '    漏蓝星 ' +
        n('blue') +
        '    末针' +
        (s[8].miss === 'idle' ? '未按' : '有输入')
    }
    save(r)
  })
  if (check) await page.addInitScript(filmClock, { fps: 60, seconds: 100, stride: 4, cursor: false })
  await page.addInitScript(slot => {
    let start,
      current,
      mode,
      count = 0,
      from = '首页'
    document.addEventListener('DOMContentLoaded', () => {
      const observe = () => {
        if (document.body.dataset.ready !== 'true') return
        const m = document.body.dataset.mode,
          now = performance.now()
        start ??= now
        if (m !== mode) {
          const previous = mode
          mode = m
          if (previous === 'inspect') return
          if (m === 'handoff' || (m === 'auto' && previous === 'result')) {
            if (current) window.reportRound({ ...current, status: '中途重开' })
            current = null
            start = now
            from = previous === 'play' ? '重开' : m === 'auto' ? '演示中接手' : '交棒或再玩'
          }
          if (m === 'play') {
            current = { id: ++count, from, input: now - start, status: '未到结算' }
            window.reportRound(current)
          }
          if (m === 'result' && current) {
            const record = JSON.parse(localStorage.getItem(slot) || 'null')?.runs?.[0]
            window.reportRound({ ...current, status: '已到结算' }, record)
            current = null
          }
        }
        if (
          m === 'play' &&
          current &&
          current.fold == null &&
          document.querySelector('#progress .knot,#progress .mended,#progress .perfect')
        ) {
          current.fold = now - start
          window.reportRound(current)
        }
      }
      const observer = new MutationObserver(observe)
      observer.observe(document.body, { attributes: true, attributeFilter: ['data-mode', 'data-ready'] })
      observer.observe(document.getElementById('progress'), {
        attributes: true,
        subtree: true,
        attributeFilter: ['class']
      })
      observe()
    })
  }, SLOT)
  await page.goto(pathToFileURL(resolve('playtest/SKYLOOM_Offline.html')).href)
  await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { polling: 50 })
  if (!check) {
    console.log('记录位置', file)
    await page.waitForEvent('close', { timeout: 0 })
  } else {
    // Clock-driven regression only. The normal launcher never injects input.
    let frame = 0
    const jump = async to => {
      frame = to
      await page.evaluate(t => window.sampleTo(t), to)
    }
    await jump(120)
    for (let i = 0; i < 2; i++) {
      if (i) {
        await page.locator('#next').evaluate(el => el.click())
        await jump(frame + 480)
      }
      const start = frame
      const keys = demoWing().edges
      const ideal = loom({ input: demoWing(), prior: demoWing(), demo: true }).stitches[0].tick
      for (let j = 0; j < keys.length; j++) {
        await jump(start + Math.round(keys[j] / 2))
        await page.keyboard[j % 2 ? 'up' : 'down']('Space')
        if (j === 1) {
          // Deliver the observer callback at the first visible fold.
          await jump(start + Math.ceil(ideal / 2))
          await jump(start + Math.ceil(ideal / 2) + 1)
        }
      }
      await jump(start + 2170)
      await page.waitForTimeout(100)
    }
    assert.equal(rows.length, 2)
    const first = loom({ input: demoWing(), prior: demoWing(), demo: true }).stitches[0].tick / 120
    for (const [i, r] of rows.entries()) {
      assert.ok(Math.abs(r.input - [2000, 8000][i]) < 3)
      assert.ok(Math.abs(r.fold - r.input - first * 1000) < 30)
    }
    assert.ok(rows[0].fold < 10000 && rows[1].fold > 10000)
    assert.ok(rows.every(r => r.status === '已到结算' && r.summary.includes('合蝶 9/9')))
    console.log('SIMULATION ONLY', rows)
  }
} finally {
  await browser.close()
}
