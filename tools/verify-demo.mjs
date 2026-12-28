// Probe packet timing, decode every picture and sample, then exercise a full
// native-speed Chrome pass. Keep each checkpoint tied to the exact input bytes.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, existsSync, mkdirSync, createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { ffmpeg, probe, inspect, loudness, processMedia, streamReference } from './media-runtime.mjs'
import { frame, fps, seconds, subtitles, cues, at, cutList } from './film-plan.mjs'
import { hash, file, out } from './distribution.mjs'
import { takes, models } from './wing-runs.mjs'
import { HZ } from '../src/physics.ts'
import { readSky } from '../tests/screen.mjs'
import { decodeChallenge } from '../src/ticket.ts'

const checkFolder = '.tmp/media6-check'
const tmp = resolve(checkFolder),
  master = resolve('.tmp/m6-film')
mkdirSync(tmp, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = tmp
const { chromium } = await import('playwright')
const total = frame(seconds)
const ordinary = process.argv.includes('--default-playback')
const report = { files: {}, captions: cues.length, images: [], streams: {} }
const asset = suffix => join(out, 'SKYLOOM_' + suffix)
const json = (path, obj) => writeFileSync(path, JSON.stringify(obj, null, 2) + '\n')
for (const suffix of ['Demo.mp4', 'Demo.webm', 'Demo.srt', 'Cover.png', 'Devpost.png', 'Poster.png'])
  report.files['SKYLOOM_' + suffix] = hash(file(asset(suffix)))
assert.equal(file(asset('Demo.srt')).toString('utf8').replaceAll('\r', ''), subtitles())
for (const [i, [a, b, text]] of cues.entries()) {
  assert.equal(a, i ? cues[i - 1][1] : 0)
  assert.ok(b > a && text.length / (b - a) < 18)
}
assert.equal(cues.at(-1)[1], seconds)
for (const [name, width, height] of [
  ['Cover.png', 1920, 1080],
  ['Devpost.png', 1440, 960],
  ['Poster.png', 3600, 2280]
]) {
  const raw = file(asset(name))
  const sky = readSky(raw)
  assert.deepEqual([sky.width, sky.height], [width, height])
  assert.ok(sky.sky > 15 && sky.contrast > 70, name)
  if (name !== 'Poster.png') assert.ok(raw.length < 5000000)
  report.images.push({ name, width, height, bytes: raw.length })
}
const flying = i => {
  const shot = cutList.find(c => i >= c.start && i < c.start + c.length)
  const source = shot.source + i - shot.start
  return (
    ['game', 'split'].includes(shot.view) && at.starts.some(t => source >= frame(t) && source < frame(t + 36))
  )
}
async function packets(path, format) {
  const info = await inspect(path)
  assert.equal(info.streams.length, 2)
  const v = info.streams.find(s => s.codec_type === 'video')
  const a = info.streams.find(s => s.codec_type === 'audio')
  const mp4 = format === 'mp4'
  assert.deepEqual(
    [v.codec_name, v.width, v.height, v.r_frame_rate, v.avg_frame_rate, v.pix_fmt, v.color_space],
    [mp4 ? 'h264' : 'vp9', 1920, 1080, '60/1', '60/1', 'yuv420p', 'bt709']
  )
  assert.deepEqual([a.codec_name, a.sample_rate, a.channels], [mp4 ? 'aac' : 'opus', '48000', 2])
  assert.ok(Math.abs(+info.format.duration - seconds) < 0.036)
  assert.equal(+info.format.size, statSync(path).size)
  const raw = await processMedia(probe, [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'packet=pts_time',
    '-of',
    'csv=p=0',
    path
  ])
  const times = raw
    .toString()
    .trim()
    .split(/\r?\n/)
    .map(line => Number(line.split(',')[0]))
    .sort((a, b) => a - b)
  assert.equal(times.length, total)
  const gaps = times.slice(1).map((x, i) => Math.round((x - times[i]) * 1000))
  const bad = gaps.filter(g => g !== 16 && g !== 17).length
  assert.equal(bad, 0)
  assert.ok(Math.abs(times[0]) < 0.01)
  assert.ok(times.every((t, i) => Math.abs(t - times[0] - i / fps) < 0.0011))
  const packets = JSON.parse(
    (
      await processMedia(probe, [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_entries',
        'packet=pts_time',
        '-of',
        'json',
        path
      ])
    ).toString()
  ).packets.map(p => Number(p.pts_time))
  const step = (mp4 ? 1024 : 960) / 48000
  const audioGaps = packets.slice(1).filter((t, i) => Math.abs(t - packets[i] - step) > 0.0011).length
  assert.ok(packets.length > 4000 && Math.abs(packets[0]) < 0.03)
  assert.ok(Math.abs(packets.at(-1) + step - seconds) < 0.036)
  assert.equal(audioGaps, 0)
  return {
    ...info,
    frames: times.length,
    gaps: bad,
    spacingMs: [Math.min(...gaps), Math.max(...gaps)],
    audioPackets: packets.length,
    audioGaps
  }
}
// A WebM container can include Opus preroll in the reported duration.
// Check the presentation start as well as the length of the decoded program.
async function timeline(path, format) {
  const { streams } = JSON.parse(
    await processMedia(probe, [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,start_time,initial_padding,sample_rate',
      '-of',
      'json',
      path
    ])
  )
  const v = streams.find(s => s.codec_type === 'video')
  const a = streams.find(s => s.codec_type === 'audio')
  const preroll = a.initial_padding ?? 0
  const videoStartMs = 1000 * Number(v.start_time)
  const firstSampleMs = 1000 * (Number(a.start_time) + preroll / Number(a.sample_rate))
  const startDeltaMs = videoStartMs - firstSampleMs
  assert.ok(Math.abs(startDeltaMs) < 500 / fps)
  const sound = report.streams[format].sound
  const decodedSamples = Math.round(sound.duration * 48000)
  const extraSamples = decodedSamples - seconds * 48000
  assert.ok(extraSamples >= 0 && extraSamples < (format === 'mp4' ? 1024 : 1))
  return {
    programSeconds: total / fps,
    videoStartMs,
    audioPrerollSamples: preroll,
    firstSampleMs: +firstSampleMs.toFixed(3),
    startDeltaMs: +startDeltaMs.toFixed(3),
    decodedSamples,
    extraSamples
  }
}
async function decode(path, format) {
  const size = 160 * 90
  let pending = Buffer.alloc(0),
    last = null,
    black = 0,
    decoded = 0,
    freeze = 0,
    maxFreeze = 0,
    minLuma = 255,
    minContrast = 255,
    log = ''
  await processMedia(
    ffmpeg,
    [
      '-hide_banner',
      '-nostats',
      '-nostdin',
      '-xerror',
      '-i',
      path,
      '-an',
      '-vsync',
      '0',
      '-vf',
      'blackdetect=d=0.001:pic_th=0.98:pix_th=0.1,scale=160:90:flags=area,format=gray',
      '-f',
      'rawvideo',
      'pipe:1'
    ],
    buf => {
      pending = Buffer.concat([pending, buf])
      let start = 0
      while (start + size <= pending.length) {
        const image = pending.subarray(start, start + size)
        let low = 255,
          high = 0,
          sum = 0,
          change = 0
        // Ignore the editorial caption strip when checking the game image.
        for (let i = 0; i < 160 * 81; i++) {
          const value = image[i]
          low = Math.min(low, value)
          high = Math.max(high, value)
          sum += value
          if (last) change += Math.abs(last[i] - value)
        }
        const mean = sum / (160 * 81)
        if (mean < 12 || high - low < 16) black++
        minLuma = Math.min(minLuma, mean)
        minContrast = Math.min(minContrast, high - low)
        freeze = last && flying(decoded) && change < 160 * 81 * 0.012 ? freeze + 1 : 0
        maxFreeze = Math.max(maxFreeze, freeze)
        decoded++
        start += size
        last = image
      }
      pending = pending.subarray(start)
    },
    line => {
      log += line
    }
  )
  writeFileSync(join(tmp, format + '-decode.log'), log)
  const intervals = (log.match(/black_start:/g) ?? []).length
  assert.equal(pending.length, 0)
  assert.equal(decoded, total)
  assert.equal(black + intervals, 0)
  assert.ok(maxFreeze <= 4, 'Unexpected hold in active flight ' + maxFreeze)
  return {
    decoded,
    black,
    intervals,
    minLuma: +minLuma.toFixed(2),
    minContrast,
    maxRepeatedFlightFrames: maxFreeze
  }
}
// Compare each encoded attack against the exact PCM window belonging to
// that visual fold. A full-program coefficient alone can hide one late cut.
function onsetRise(pcm, sample) {
  // Measure the energy change across the cut at the visual event, using
  // adjacent 15 ms windows. This also catches a mistimed master mix, which
  // could otherwise correlate perfectly with its own encoded sound.
  function energy(from) {
    let total = 0
    for (let j = from; j < from + 720; j++) total += (pcm[2 * j] - pcm[2 * j - 2]) ** 2
    return total
  }
  return +(10 * Math.log10(energy(sample) / energy(sample - 720))).toFixed(2)
}
function syncChecks(pcm, ref) {
  const events = [
    ['hook', 0, 0],
    ['solo', 3, 0],
    ['duo', 2, 0],
    ['save', 1, 2],
    ['finale', 2, 6],
    ['finale', 2, 7],
    ['finale', 2, 8]
  ]
  return events.map(([name, run, index]) => {
    const cut = cutList.find(c => c.name === name)
    const n = frame(at.starts[run]) + Math.ceil((models[run].stitches[index].tick * fps) / HZ) - cut.source
    assert.ok(n >= 0 && n < cut.length)
    const picture = cut.start + n
    const start = (picture * 48000) / fps
    let best = -1,
      offset = 0
    // First differences emphasize the paper transients above the bass.
    for (let lag = -960; lag <= 960; lag++) {
      let xx = 0,
        xy = 0,
        yy = 0
      for (let j = start - 480; j < start + 7680; j += 4) {
        const k = 2 * (j + lag)
        const x = ref[2 * j] - ref[2 * j - 2],
          y = pcm[k] - pcm[k - 2]
        xx += x * x
        xy += x * y
        yy += y * y
      }
      const r = xy / Math.sqrt(xx * yy)
      if (r > best) {
        best = r
        offset = lag
      }
    }
    const item = {
      name,
      picture,
      offsetSamples: offset,
      attackCorrelation: +best.toFixed(5),
      onsetRiseDb: onsetRise(pcm, start),
      oneFrameEarlyDb: onsetRise(pcm, start - 48000 / fps),
      oneFrameLateDb: onsetRise(pcm, start + 48000 / fps),
      secondStrikeDb: onsetRise(pcm, start + 2256)
    }
    assert.ok(
      item.onsetRiseDb > 6 &&
        Math.max(item.oneFrameEarlyDb, item.oneFrameLateDb) < 6 &&
        item.secondStrikeDb > 0,
      JSON.stringify(item)
    )
    assert.ok(best > 0.75 && Math.abs(offset) <= 48, JSON.stringify(item))
    return item
  })
}
async function sound(path) {
  const level = loudness(path)
  assert.ok(level.lufs >= -18 && level.lufs <= -14 && level.truePeakDb <= -1, JSON.stringify(level))
  const bytes = await processMedia(ffmpeg, [
    '-v',
    'error',
    '-nostdin',
    '-xerror',
    '-i',
    path,
    '-vn',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-f',
    'f32le',
    'pipe:1'
  ])
  const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
  const duration = pcm.length / 96000
  assert.ok(Math.abs(duration - seconds) < 0.036)
  let peak = 0,
    clipped = 0,
    quietest = 1,
    stereo = 0
  for (let k = 0; k < pcm.length; k += 24000) {
    const end = Math.min(k + 24000, pcm.length)
    let sum = 0
    for (let j = k; j < end; j += 2) {
      const l = pcm[j],
        r = pcm[j + 1]
      const top = Math.max(Math.abs(l), Math.abs(r))
      peak = Math.max(peak, top)
      if (top >= 1) clipped++
      sum += l * l + r * r
      stereo += (l - r) ** 2
    }
    // Include encoder padding in peak checks, but compare equal-length RMS windows.
    if (end - k === 24000) quietest = Math.min(quietest, Math.sqrt(sum / 24000))
  }
  assert.ok(
    peak > 0.2 && peak < 1 && stereo > 1 && quietest > 0.0001,
    JSON.stringify({ peak, stereo, quietest })
  )
  const result = {
    ...level,
    duration: +duration.toFixed(5),
    peak: +peak.toFixed(5),
    clipped,
    minimumQuarterSecondRms: +quietest.toFixed(6)
  }
  if (existsSync(join(master, 'mix.f32'))) {
    const raw = readFileSync(join(master, 'mix.f32'))
    const ref = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4)
    let xx = 0,
      xy = 0,
      yy = 0
    for (let i = 0; i < Math.min(pcm.length, ref.length); i++) {
      xx += ref[i] ** 2
      yy += pcm[i] ** 2
      xy += ref[i] * pcm[i]
    }
    result.masterCorrelation = +(xy / Math.sqrt(xx * yy)).toFixed(6)
    assert.ok(result.masterCorrelation > 0.975, JSON.stringify(result))
    result.folds = syncChecks(pcm, ref)
  }
  return result
}
async function quality(path, format) {
  const originals = join(master, 'frames')
  if (!existsSync(join(originals, '000000.png'))) return null
  const stats = checkFolder + '/ssim-' + format + '.txt'
  const graph =
    '[0:v]settb=1/60,setpts=N[ref];[1:v]settb=1/60,setpts=N[film];[ref][film]ssim=stats_file=' + stats
  const base = ['-v', 'error', '-nostdin', '-xerror']
  await streamReference(
    [
      ...base,
      '-framerate',
      String(fps),
      '-i',
      join(originals, '%06d.png'),
      '-vsync',
      '0',
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-pix_fmt',
      'yuv420p',
      '-f',
      'rawvideo',
      'pipe:1'
    ],
    [
      ...base,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'yuv420p',
      '-video_size',
      '1920x1080',
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      '-i',
      path,
      '-filter_complex',
      graph,
      '-an',
      '-f',
      'null',
      '-'
    ]
  )
  const values = readFileSync(stats, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((line, i) => {
      assert.equal(+line.match(/^n:(\d+)/)[1], i + 1)
      return Number(line.match(/All:([0-9.]+)/)[1])
    })
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const result = { frames: values.length, meanSSIM: +mean.toFixed(6), minimumSSIM: Math.min(...values) }
  assert.equal(values.length, total)
  assert.ok(mean > 0.98 && result.minimumSSIM > 0.9, JSON.stringify(result))
  return result
}
async function playback(path, format) {
  const errors = []
  // Headless Chrome has no physical refresh clock. Give the compositor headroom
  // while the HTML media clock still runs at the native playback rate.
  const args = ordinary
    ? ['--disable-background-networking']
    : [
        '--disable-background-networking',
        '--disable-frame-rate-limit',
        '--disable-gpu-vsync',
        '--disable-renderer-backgrounding'
      ]
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args
  })
  const size = statSync(path).size
  const server = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(
        '<!doctype html><link rel="icon" href="data:,"><style>body{margin:0}video{width:100vw;height:100vh;display:block}</style><video muted preload="auto"></video><script>document.querySelector("video").src="/film"</script>'
      )
      return
    }
    if (req.url !== '/film') return res.writeHead(404).end()
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    const start = range ? +range[1] : 0
    const end = range?.[2] ? Math.min(+range[2], size - 1) : size - 1
    if (start > end) return res.writeHead(416).end()
    res.writeHead(range ? 206 : 200, {
      'Accept-Ranges': 'bytes',
      'Content-Type': 'video/' + format,
      'Content-Length': end - start + 1,
      ...(range ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + size } : {})
    })
    const stream = createReadStream(path, { start, end })
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  try {
    const ready = async () => {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', e => {
        if (e.type() === 'error') errors.push(e.text())
      })
      await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => document.querySelector('video').readyState >= 3)
      return page
    }
    const page = await ready()
    const points = [
      0.5, 1.05, 2.4, 5, 8, 12.4, 17.5, 21.65, 24.5, 29.2, 31.57, 36.37, 43.65, 49.3, 54.44, 55.19, 58.1,
      62.3, 66.2, 71.1, 74.8, 79.8, 83.6, 90.2
    ]
    const codes = []
    for (const t of points) {
      const bytes = Buffer.from(
        await page.evaluate(async time => {
          const v = document.querySelector('video')
          v.pause()
          await new Promise((ok, fail) => {
            v.onseeked = ok
            v.onerror = () => fail(Error('Seek failed'))
            setTimeout(() => fail(Error('Seek timed out')), 9000)
            v.currentTime = time
          })
          const c = document.createElement('canvas')
          c.width = v.videoWidth
          c.height = v.videoHeight
          c.getContext('2d').drawImage(v, 0, 0)
          return c.toDataURL().split(',')[1]
        }, t),
        'base64'
      )
      const sky = readSky(bytes)
      assert.ok(
        sky.width === 1920 && sky.height === 1080 && sky.mean > 55 && sky.contrast > 40,
        JSON.stringify([t, sky])
      )
      if (t === 66.2 || t === 71.1) {
        const { data, width, height } = PNG.sync.read(bytes)
        const payload = jsQR(new Uint8ClampedArray(data), width, height)?.data
        assert.ok(payload, 'Encoded QR at ' + t)
        if (t === 66.2) {
          assert.ok(
            payload.includes('#002 x #003') &&
              payload.includes('TOTAL 25960') &&
              payload.includes('BUTTERFLIES 9/9')
          )
          codes.push('offline total 25960')
        } else {
          const r = decodeChallenge(new URL(payload).hash.slice(7))
          assert.equal(r.relay, 17280)
          assert.deepEqual(r.prior.edges, takes[1].edges)
          codes.push('local challenge 17280, matching prior')
        }
      }
      writeFileSync(join(tmp, format + '-' + t + '.png'), bytes)
    }
    await page.close()
    const screen = await ready()
    console.log('Starting real-time Chrome playback', format)
    const run = await screen.evaluate(async () => {
      const v = document.querySelector('video')
      const waiting = []
      v.onwaiting = () => {
        if (v.currentTime > 0.05) waiting.push(v.currentTime)
      }
      const begin = performance.now()
      const done = new Promise((ok, fail) => {
        v.onended = ok
        v.onerror = () => fail(Error('Playback failed'))
        setTimeout(() => fail(Error('Playback timeout')), 120000)
      })
      await v.play()
      await done
      const q = v.getVideoPlaybackQuality()
      return {
        frames: q.totalVideoFrames,
        dropped: q.droppedVideoFrames,
        waiting,
        rate: v.playbackRate,
        elapsed: +((performance.now() - begin) / 1000).toFixed(3)
      }
    })
    const result = { chrome: browser.version(), args, codes, points, run, errors }
    console.log(format, 'playback', JSON.stringify(run))
    json(join(tmp, format + (ordinary ? '-default' : '') + '-playback.json'), result)
    assert.equal(run.rate, 1)
    assert.ok(Math.abs(run.elapsed - seconds) < 2)
    assert.equal(run.frames, total)
    // In the extra, capped check collect both formats before rejecting
    // any missed presentations. The main check never caches a failed run.
    if (!ordinary) assert.equal(run.dropped, 0)
    assert.deepEqual(run.waiting, [])
    assert.deepEqual(errors, [])
    return result
  } finally {
    await browser.close()
    await new Promise(done => server.close(done))
  }
}

for (const format of ['mp4', 'webm']) {
  const path = asset('Demo.' + format)
  const fingerprint = report.files['SKYLOOM_Demo.' + format]
  if (ordinary) {
    report.streams[format] = { sha256: fingerprint, playback: await playback(path, format) }
    continue
  }
  const cache = join(tmp, format + '-progress.json')
  const prior = existsSync(cache) ? JSON.parse(file(cache)) : {}
  const result =
    process.argv.includes('--resume') && prior.sha256 === fingerprint ? prior : { sha256: fingerprint }
  report.streams[format] = result
  for (const [key, fn] of Object.entries({ packets, decode, sound, timeline, quality, playback })) {
    if (result[key] || (key === 'playback' && process.argv.includes('--offline-only'))) continue
    result[key] = await fn(path, format)
    json(cache, result)
    console.log(format, key, JSON.stringify(result[key]).slice(0, 390))
  }
}
const mode = ordinary ? 'default' : process.argv.includes('--offline-only') ? 'analysis' : 'report'
json(join(tmp, mode + '.json'), report)
if (ordinary) {
  for (const [name, stream] of Object.entries(report.streams))
    assert.equal(stream.playback.run.dropped, 0, name + ' dropped presentations at the default frame cap')
}
console.log('Both encodes passed', mode, total, 'frames each', cues.length, 'captions')
