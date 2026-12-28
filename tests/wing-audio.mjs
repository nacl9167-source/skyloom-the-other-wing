// Render the game's own Web Audio graph at 48 kHz. Route a second tap
// from the music bus to a separate channel only for the balance measurement.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer, preview } from 'vite'
import { loudness } from '../tools/media-runtime.mjs'
import { models, takes, demo } from '../tools/wing-runs.mjs'
import { watch, open, clickAt } from '../tools/stage.mjs'
import { filmClock } from '../tools/film-clock.mjs'

const dir = resolve('.tmp/m6-audio')
mkdirSync(dir, { recursive: true })
process.env.TMP = process.env.TEMP = process.env.TMPDIR = dir
const { chromium } = await import('playwright')
const server = await createServer({
  configFile: false,
  envFile: false,
  publicDir: false,
  logLevel: 'silent',
  optimizeDeps: { noDiscovery: true },
  plugins: [
    {
      name: 'local-mix',
      configureServer(s) {
        s.middlewares.use('/probe', (_req, res) => {
          res.setHeader('Content-Type', 'text/html')
          res.end('<!doctype html><link rel="icon" href="data:,">')
        })
      }
    }
  ],
  server: { host: '127.0.0.1', port: 4657, hmr: false, watch: null, open: false }
})
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--disable-background-networking']
})
const rate = 48000
const report = { chrome: browser.version(), rate, channels: 'dual mono', runs: [], errors: [] }
const round = n => +n.toFixed(3)
const quiet = [
  [1.2, 1.9],
  [2.56, 3.05],
  [24.1, 25.4],
  [33.43, 34.75]
]
function rms(data, a, b) {
  let sum = 0
  const from = Math.round(a * rate),
    end = Math.round(b * rate)
  for (let i = from; i < end; i++) sum += data[i] ** 2
  return Math.sqrt(sum / (end - from))
}
async function render({ session, mute, rate }) {
  const { Air } = await import('/src/sound.ts')
  const { loom } = await import('/src/stitch.ts')
  const run = loom(session)
  let seed = 23,
    time = 0
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  window.AudioContext = class extends OfflineAudioContext {
    constructor() {
      super(2, 36 * rate, rate)
    }
    get state() {
      return 'running'
    }
    get currentTime() {
      return time
    }
    createWaveShaper() {
      this.output = super.createWaveShaper()
      return this.output
    }
  }
  const air = new Air()
  air.start()
  const ctx = air.ctx
  const sum = ctx.createChannelMerger(2)
  ctx.output.disconnect()
  ctx.output.connect(sum, 0, 0)
  air.music.connect(sum, 0, 1)
  sum.connect(ctx.destination)
  const paper = []
  const play = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (!this.loop) paper.push(args[0])
    return play.apply(this, args)
  }
  const presses = session.input.edges.filter((_, i) => i % 2 === 0)
  for (let i = 1; i < run.frames.length; i++) {
    time = Math.ceil(i / 2) / 60
    if (mute.includes(i)) air.toggle()
    if (presses.includes(i - 1)) air.rustle()
    air.step(run, run.frames[i], run.frames[i - 1])
    if (i % 2 === 0) air.glide(run.frames[i])
  }
  const rendered = await ctx.startRendering()
  for (const channel of [0, 1]) {
    const bytes = new Uint8Array(rendered.getChannelData(channel).buffer)
    for (let offset = 0; offset < bytes.length; offset += 192000)
      await window.recordChannel(channel, bytes.subarray(offset, offset + 192000).toBase64())
  }
  return { paper, knots: run.frames.at(-1).knots, volume: air.master.gain.value }
}
async function buttonCheck() {
  const site = await preview({
    configFile: false,
    envFile: false,
    preview: { host: '127.0.0.1', port: 4658, open: false }
  })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'en-US' })
  const blocks = []
  try {
    await page.exposeFunction('receivePCM', bytes => blocks.push(Buffer.from(bytes, 'base64')))
    await page.addInitScript(filmClock, { fps: 60, seconds: 4, cursor: false })
    await open(page, site.resolvedUrls.local[0], report.errors)
    const state = async muted => {
      assert.equal(await page.getAttribute('#sound', 'aria-pressed'), String(muted))
      assert.equal(await page.getAttribute('#sound', 'aria-label'), muted ? 'Unmute' : 'Mute')
    }
    const to = frame => page.evaluate(n => window.sampleTo(n), frame)
    await state(false)
    await to(0)
    await page.keyboard.down('Space')
    await to(60)
    await clickAt(page, '#sound')
    await state(true)
    await to(93)
    await page.keyboard.up('Space')
    await to(120)
    await clickAt(page, '#sound')
    await state(false)
    await to(193)
    await clickAt(page, '#sound')
    await state(true)
    await to(239)
    await page.evaluate(() => window.finishAudio())
    const bytes = Buffer.concat(blocks)
    assert.equal(bytes.length, rate * 4 * 4)
    const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
    assert.ok(rms(pcm, 0.6, 0.98) > 0.001 && rms(pcm, 2.1, 3.2) > 0.001)
    const silent = pcm.subarray(rate + 720, rate * 2)
    assert.ok(silent.every(v => v === 0))
    assert.ok(pcm.subarray(193 * 800 + 720).every(v => v === 0))
    await page.reload()
    await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { polling: 50 })
    await state(true)
    return { viewport: '390x844', clicks: 3, mutedSamples: silent.length, restored: true, persisted: true }
  } finally {
    await page.close()
    await site.close()
  }
}
try {
  report.button = await buttonCheck()
  console.log('Release button', JSON.stringify(report.button))
  for (const [i, name] of ['tear', 'clutch', 'perfect', 'reach', 'mute'].entries()) {
    if (process.argv.includes('--mute') && name !== 'mute') continue
    const page = await browser.newPage()
    watch(page, report.errors)
    const blocks = [[], []]
    await page.exposeFunction('recordChannel', (ch, data) => blocks[ch].push(Buffer.from(data, 'base64')))
    await page.goto(server.resolvedUrls.local[0] + 'probe')
    const n = i === 4 ? 2 : i
    const session = {
      input: takes[n],
      prior: n ? takes[n - 1] : demo,
      demo: !n,
      priorKnots: models[n - 1]?.frames.at(-1).joined
    }
    const mute = i === 4 ? quiet.flat().map(t => Math.round(t * 60) * 2) : []
    const { paper, knots, volume } = await page.evaluate(render, { session, mute, rate })
    await page.close()
    const [game, music] = blocks.map(channel => {
      const b = Buffer.concat(channel)
      assert.equal(b.length, 36 * rate * 4)
      return new Float32Array(b.buffer, b.byteOffset, b.length / 4)
    })
    const stereo = new Float32Array(2 * game.length)
    let peak = 0,
      clipped = 0
    for (let j = 0; j < game.length; j++) {
      const v = game[j]
      assert.ok(Number.isFinite(v))
      peak = Math.max(peak, Math.abs(v))
      if (Math.abs(v) >= 1) clipped++
      stereo[j * 2] = stereo[j * 2 + 1] = v
    }
    const path = join(dir, name + '.f32')
    writeFileSync(path, Buffer.from(stereo.buffer))
    const stats = { name, knots, ...loudness(path, true), clipped, peak: round(peak) }
    assert.ok(clipped === 0 && stats.truePeakDb < -1)
    assert.equal(knots, models[n].frames.at(-1).knots)
    if (!mute.length) {
      assert.ok(Math.abs(stats.lufs + 23) <= 0.5, JSON.stringify(stats))
      stats.folds = 0
      for (const s of models[n].stitches.filter(f => f.relay)) {
        const frame = Math.ceil(s.tick / 2) / 60
        for (const offset of [0, 0.047]) assert.ok(paper.some(t => Math.abs(t - frame - offset) < 1e-6))
        stats.folds++
      }
      const phrases = [
        [0, 8],
        [8, 25],
        [25, 33.5]
      ]
      stats.musicDbRelativeToMix = phrases.map(([a, b]) =>
        round(20 * Math.log10((volume * rms(music, a, b)) / rms(game, a, b)))
      )
      for (const d of stats.musicDbRelativeToMix) assert.ok(d > -30 && d < -4, JSON.stringify(stats))
    } else {
      stats.silentSamples = 0
      stats.switches = mute.length
      // At each switch, inspect the first 160 sample intervals (3.33 ms).
      // An instantaneous mute under the sustained chord at 24.1 s would
      // jump by 0.042 of full scale. Keep that hard cut as a negative control.
      let hardCut = 0,
        largestStep = 0
      for (const tick of mute) {
        const at = (rate * tick) / 120
        hardCut = Math.max(hardCut, Math.abs(game[at - 1]))
        for (let k = at; k < at + 160; k++)
          largestStep = Math.max(largestStep, Math.abs(game[k] - game[k - 1]))
      }
      assert.ok(hardCut > 0.02 && largestStep < 0.02)
      stats.hardCutStep = +hardCut.toFixed(5)
      stats.maxSwitchStep = +largestStep.toFixed(5)
      for (let j = 0; j < mute.length; j += 2) {
        const first = (rate * mute[j]) / 120,
          last = (rate * mute[j + 1]) / 120
        const silence = game.subarray(first + rate * 0.015, last)
        assert.ok(
          silence.every(v => v === 0),
          'Output after mute at ' + first / rate
        )
        assert.ok(rms(game, last / rate + 0.05, last / rate + 0.3) > 0.001)
        stats.silentSamples += silence.length
      }
    }
    console.log(JSON.stringify(stats))
    report.runs.push(stats)
  }
  assert.deepEqual(report.errors, [])
} finally {
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  await browser.close()
  await server.close()
}
