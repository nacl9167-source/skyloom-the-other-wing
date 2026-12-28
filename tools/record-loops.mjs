// The GIFs are small edits of the verified lossless Chrome frames. Keep the
// native game viewport and give the captions a dedicated legible bottom rail.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { hash, out } from './distribution.mjs'
import { inspect, processMedia, ffmpeg, probe } from './media-runtime.mjs'
import { loops, loopRate } from './loop-plan.mjs'

const preview = process.argv.includes('--preview')
const folder = resolve(preview ? '.tmp/m6-loop-preview' : '.tmp/m6-loops'),
  master = resolve('.tmp/m6-film')
const gallery = join(preview ? folder : out, 'Gallery')
mkdirSync(folder, { recursive: true })
mkdirSync(gallery, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = folder
const { chromium } = await import('playwright')
const capture = JSON.parse(readFileSync(join(master, 'capture.json')))
assert.equal(capture.build, hash(readFileSync('dist/index.html')))
const pad = n => String(n).padStart(6, '0') + '.png'
let hashes
if (preview) {
  hashes = []
  for (const { n, next } of loops[0].frames)
    for (const frame of [n, next])
      if (frame != null) hashes[frame] = hash(readFileSync(join(master, 'frames', pad(frame))))
} else {
  const digest = readFileSync(join(master, 'frame-sha256.txt'))
  assert.ok(capture.complete && !capture.rehearsal && capture.frames === 5550)
  assert.equal(capture.hashes, hash(digest))
  hashes = digest.toString().trim().split(/\r?\n/)
}
const issues = []
const server = createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html')
    res.end('<!doctype html><link rel="icon" href="data:,"><canvas></canvas>')
    return
  }
  const id = req.url.match(/^\/(\d{1,4})\.png$/)?.[1]
  if (!id || !hashes[+id]) {
    res.writeHead(404).end()
    return
  }
  const bytes = readFileSync(join(master, 'frames', pad(+id)))
  if (hash(bytes) !== hashes[+id]) {
    issues.push('Source mismatch ' + id)
    res.writeHead(422).end()
    return
  }
  res.setHeader('Content-Type', 'image/png')
  res.end(bytes)
})
await new Promise(done => server.listen(0, '127.0.0.1', done))

function canvasSetup() {
  const canvas = document.querySelector('canvas')
  canvas.width = 1344
  canvas.height = 756
  const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  c.imageSmoothingQuality = 'high'
  const picture = async n => {
    const src = new Image()
    src.src = '/' + n + '.png'
    await src.decode()
    if (src.width !== 1920 || src.height !== 1080) throw Error('Invalid frame ' + n)
    return src
  }
  window.compose = async ({ n, next, alpha, message, title }) => {
    const draw = image => c.drawImage(image, 0, 0, 1920, 984, 0, 0, canvas.width, 688)
    draw(await picture(n))
    if (next !== undefined) {
      c.globalAlpha = alpha
      draw(await picture(next))
      c.globalAlpha = 1
    }
    // One fixed label per loop and one short instruction per shot.
    c.fillStyle = '#071c39'
    c.fillRect(0, 688, canvas.width, 68)
    const ink = c.createLinearGradient(0, 0, canvas.width, 0)
    ink.addColorStop(0, '#6deaff')
    ink.addColorStop(0.5, '#fff3b4')
    ink.addColorStop(1, '#fdbb57')
    c.fillStyle = ink
    c.fillRect(0, 688, canvas.width, 2)
    c.save()
    c.translate(36, 722)
    c.rotate(Math.PI / 4)
    c.fillStyle = '#ffdb85'
    c.fillRect(-7, -7, 14, 14)
    c.restore()
    c.textBaseline = 'middle'
    c.textAlign = 'left'
    c.fillStyle = '#ffe0a0'
    c.font = 'bold 26px "Segoe UI",sans-serif'
    c.letterSpacing = '2.5px'
    const label = title.toUpperCase()
    c.fillText(label, 62, 723)
    const end = 62 + c.measureText(label).width
    c.textAlign = 'right'
    c.fillStyle = '#f5fbff'
    c.font = '600 32px "Segoe UI",sans-serif'
    c.letterSpacing = '0px'
    if (1312 - c.measureText(message).width < end + 36) throw Error('Loop caption overflow')
    c.fillText(message, 1312, 722)
    return canvas.toDataURL('image/png').split(',')[1]
  }
}
const common = ['-hide_banner', '-nostdin', '-v', 'error', '-y', '-xerror']
async function encode(name, path, width) {
  const input = ['-framerate', String(loopRate), '-i', join(path, '%06d.png')]
  const scale = 'scale=' + width + ':-2:flags=lanczos'
  const palette = join(path, 'palette.png')
  await processMedia(ffmpeg, [
    ...common,
    ...input,
    '-vf',
    scale + ',palettegen=stats_mode=full',
    '-frames:v',
    '1',
    palette
  ])
  const dest = join(path, name)
  await processMedia(ffmpeg, [
    ...common,
    ...input,
    '-i',
    palette,
    '-filter_complex',
    '[0:v]' + scale + '[rgb];[rgb][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-gifflags',
    '+offsetting+transdiff',
    '-loop',
    '0',
    dest
  ])
  return dest
}
async function validate(spec, file) {
  const bytes = readFileSync(file)
  const info = await inspect(file)
  const [v] = info.streams
  assert.equal(v.codec_name, 'gif')
  assert.equal(bytes.toString('ascii', 0, 6), 'GIF89a')
  assert.ok(bytes.includes(Buffer.concat([Buffer.from('NETSCAPE2.0'), Buffer.from([3, 1, 0, 0, 0])])))
  const durations = JSON.parse(
    (
      await processMedia(probe, [
        '-v',
        'error',
        '-show_entries',
        'packet=duration_time,pts_time',
        '-of',
        'json',
        file
      ])
    ).toString()
  ).packets
  assert.equal(durations.length, spec.frames.length)
  for (const [i, p] of durations.entries()) {
    assert.ok(Math.abs(+p.duration_time - 1 / loopRate) < 0.00001)
    assert.ok(Math.abs(+p.pts_time - i / loopRate) < 0.00001)
  }
  const gray = await processMedia(ffmpeg, [
    ...common,
    '-i',
    file,
    '-vf',
    'scale=320:180:flags=area,format=gray',
    '-vsync',
    '0',
    '-f',
    'rawvideo',
    'pipe:1'
  ])
  const n = 320 * 180
  const count = gray.length / n
  assert.equal(count, spec.frames.length)
  const differences = []
  let darkest = 255
  for (let i = 0; i < count; i++) {
    let sum = 0,
      luma = 0
    const next = (i + 1) % count
    for (let p = 0; p < n; p++) {
      const val = gray[i * n + p]
      luma += val
      sum += Math.abs(val - gray[next * n + p])
    }
    darkest = Math.min(darkest, luma / n)
    differences.push(sum / n)
  }
  const seam = differences.at(-1)
  const p95 = differences.toSorted((a, b) => a - b)[Math.floor(count * 0.95)]
  assert.ok(darkest > 30 && seam < p95, 'Unexpected flash at the loop boundary')
  assert.ok(bytes.length < 5000000)
  writeFileSync(join(gallery, spec.file), bytes)
  return {
    file: spec.file,
    bytes: bytes.length,
    width: v.width,
    height: v.height,
    frames: count,
    seconds: count / loopRate,
    fps: loopRate,
    infinite: true,
    minMeanLuma: +darkest.toFixed(2),
    seamMeanDifference: +seam.toFixed(3),
    p95MeanDifference: +p95.toFixed(3),
    sha256: hash(bytes)
  }
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--force-color-profile=srgb', '--disable-background-networking']
})
const report = { master: capture.hashes, chrome: browser.version(), loops: [] }
try {
  const page = await browser.newPage()
  page.on('pageerror', e => issues.push(e.message))
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.evaluate(canvasSetup)
  for (const spec of preview ? loops.slice(0, 1) : loops) {
    const dir = join(folder, spec.file.split('.')[0])
    mkdirSync(dir, { recursive: true })
    for (const [i, s] of spec.frames.entries()) {
      const data = await page.evaluate(f => window.compose(f), { ...s, title: spec.title })
      writeFileSync(join(dir, pad(i)), Buffer.from(data, 'base64'))
    }
    assert.deepEqual(issues, [])
    let dest
    for (const w of [672, 640, 608, 576, 544, 512]) {
      dest = await encode(spec.file, dir, w)
      const length = readFileSync(dest).length
      console.log(spec.file, w, length)
      if (length < 5000000) break
    }
    report.loops.push(await validate(spec, dest))
  }
  writeFileSync(join(folder, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(report.loops.length, 'loop boundaries, frame delays and decoded images passed.')
} finally {
  await browser.close()
  await new Promise(done => server.close(done))
}
