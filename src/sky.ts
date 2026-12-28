import { type Pen, gradient, glow, line, random, dot, star, ring, TAU } from './art'
import b0 from './sky/bank0.png'
import b1 from './sky/bank1.png'
import b2 from './sky/bank2.png'
import b3 from './sky/bank3.png'

const sprites = [b0, b1, b2, b3].map(url => {
  const pic = new Image()
  pic.src = url
  return pic
})
export const decoded = Promise.all(sprites.map(pic => pic.decode()))

function backdrop(c: Pen, w: number, h: number) {
  const fill = c.createLinearGradient(0, 0, 0, h)
  for (const [s, ink] of [
    [0, '#071a36'],
    [0.18, '#103569'],
    [0.39, '#1e64b0'],
    [0.6, '#6dbaff'],
    [0.715, '#cff2ff'],
    [1, '#275ca0']
  ] as const)
    fill.addColorStop(s, ink)
  c.fillStyle = fill
  c.fillRect(0, 0, w, h)
  glow(c, w * 0.82, h * 0.54, Math.max(h * 0.65, w * 0.48), '#6bd9ff61')
  glow(c, w * 0.71, h * 0.68, h * 0.42, '#fff4d9af')
  for (let i = 0; i < 175; i++) {
    const x = w * random(i),
      y = h * random(i + 500) * 0.67
    c.globalAlpha = (1 - y / h) * (0.22 + 0.74 * random(i + 200))
    if (i % 13 === 0) star(c, x, y, random(i + 413) * 4 + 1.6)
    else dot(c, x, y, 0.35 + random(i + 5000) * 0.92, '#f3ffff')
  }
  c.globalAlpha = 1
  // Thin, high cirrus
  for (let i = 0; i < 34; i++) {
    const x = w * random(i + 81),
      y = h * (0.37 + 0.28 * random(i + 78))
    const dx = (0.1 + random(i + 19) * 0.24) * w
    const g = gradient(c, x - dx, y, x + dx, y, '#f8ffff00', '#eefaff10', '#eefaff00')
    c.beginPath()
    c.moveTo(x - dx, y + dx * 0.056)
    c.quadraticCurveTo(x, y, x + dx, y - dx * 0.12)
    c.quadraticCurveTo(x + dx * 0.24, y + 4, x - dx, y + dx * 0.056)
    c.fillStyle = g
    c.fill()
  }
  const u = w * 0.77,
    v = h * 0.61
  glow(c, u, v, h * 0.28, '#ffeeb956')
  glow(c, u, v, h * 0.085, '#fff5da93')
  for (let i = 0; i < 8; i++) {
    c.beginPath()
    c.moveTo(u, v)
    c.lineTo(u - w * (0.08 + i * 0.145), 0)
    c.lineTo(u - w * (0.01 + i * 0.145), 0)
    c.fillStyle = gradient(c, u, v, u, 0, '#fffeed0a', '#fffeed00')
    c.fill()
  }
}

// SwiftShader's GPU canvas path makes a tiled cloud scene expensive to submit.
// Ask Chrome for a CPU canvas in that case. All drawing remains Canvas 2D.
function detectSoftware() {
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
  if (!gl) return true
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const value = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return /swiftshader|llvmpipe|software/i.test(value)
}
export const software = detectSoftware()
const backdrops = new WeakMap<Pen, HTMLCanvasElement>()
// On software devices, scale each billow once for the current viewport. Its
// only motion during a flight is translation. Keep the poster's native scale.
const scaledBanks = new Map<string, HTMLCanvasElement>()
function scaledBank(id: number, width: number, height: number, alpha: number) {
  const key = [id, width, height, alpha].join(':')
  let image = scaledBanks.get(key)
  if (!image) {
    image = document.createElement('canvas')
    image.width = width
    image.height = height
    const layer = image.getContext('2d', { willReadFrequently: true })!
    layer.imageSmoothingQuality = 'high'
    layer.globalAlpha = alpha
    layer.drawImage(sprites[id], 0, 0, width, height)
    scaledBanks.set(key, image)
  }
  return image
}
let cloudFrame: HTMLCanvasElement
let camera = NaN,
  stamp = -1

export function sky(c: Pen, w: number, h: number, t: number, distance: number, poster = false, part = 0) {
  const narrow = w / h < 0.86
  if (software && !poster && !part) {
    const refresh = !cloudFrame || cloudFrame.width !== Math.round(w) || cloudFrame.height !== Math.round(h)
    if (refresh) {
      scaledBanks.clear()
      cloudFrame = document.createElement('canvas')
      cloudFrame.width = Math.round(w)
      cloudFrame.height = Math.round(h)
    }
    if (refresh || Math.abs(distance - camera) >= 1 / 22 || Math.abs(t - stamp) > 0.14) {
      paintBanks(
        cloudFrame.getContext('2d', { alpha: false, willReadFrequently: true })!,
        w,
        h,
        t,
        distance,
        poster
      )
      camera = distance
      stamp = t
    }
    c.drawImage(cloudFrame, 0, 0, w, h)
  } else paintBanks(c, w, h, t, distance, poster, part)
  for (let i = 0; i < 44; i++) {
    const x = (random(i + 1411) * w - (((distance * 67 + t * 5) * (1 + random(i + 11) * 2)) % w) + w) % w
    const y = random(i + 572) * h * 0.95
    const l = (2 + random(i + 96) * 12) * (narrow ? 0.5 : 1)
    line(c, '#dffaff61', 0.9, x, y, x + l, y - l * 0.12)
    if (i % 8 === 1) star(c, x, y, 2.8 + Math.sin(t + i) * 2, '#e1faff')
  }
}
function paintBanks(c: Pen, w: number, h: number, t: number, distance: number, poster: boolean, part = 0) {
  const wide = Math.max(w, h * 1.06)
  let cache = backdrops.get(c)
  if (!cache || cache.width !== Math.round(w) || cache.height !== Math.round(h)) {
    cache = document.createElement('canvas')
    cache.width = Math.round(w)
    cache.height = Math.round(h)
    backdrop(cache.getContext('2d', { willReadFrequently: software })!, w, h)
    backdrops.set(c, cache)
  }
  c.drawImage(cache, 0, 0, w, h)
  // Each bank repeats beyond both edges. Distance moves the flying camera,
  // wall time moves clouds even on the invitation screen.
  function bank(
    id: number,
    x: number,
    y: number,
    size: number,
    height: number,
    speed: number,
    alpha: number
  ) {
    const b = sprites[id],
      width = wide * size
    if (!b.naturalWidth) return
    const period = w + width * 1.02
    let u = (x * w + width * 0.5 - (distance + t * 0.09) * speed * wide + period) % period
    if (u < 0) u += period
    if (part) {
      u += (u - width * 0.5 < w * 0.5 ? -1 : 1) * part * w * 0.31
      y += part * 0.15
    }
    if (software && !poster) {
      const image = scaledBank(id, Math.round(width), Math.round(height * h), alpha)
      c.drawImage(image, Math.round(u - width), Math.round(y * h))
    } else {
      c.globalAlpha = alpha
      c.drawImage(b, u - width, y * h, width, height * h)
    }
  }
  for (let i = 0; i < 9; i++)
    bank(
      (i + 2) % 4,
      i * 0.14 - 0.075,
      0.57 + random(i + 23) * 0.076,
      0.38,
      0.13 + random(24 + i) * 0.15,
      0.003,
      0.61
    )
  for (let i = 0; i < 6; i++)
    bank(
      (i + 1) % 4,
      i * 0.22 - 0.053,
      0.63 + random(i + 101) * 0.045,
      0.54,
      0.21 + random(i + 214) * 0.15,
      0.008,
      0.82
    )
  c.globalAlpha = 1
  c.fillStyle = gradient(c, 0, 0.67 * h, 0, h, '#c8eaff00', '#86bcf3', '#3067b0')
  c.fillRect(0, h * 0.67, w, h * 0.33)
  bank(0, -0.04, poster ? 0.53 : 0.36, 0.51, 0.54, 0.021, 0.91)
  bank(3, 1.03, poster ? 0.48 : 0.32, 0.55, 0.61, 0.019, 0.94)
  bank(1, 0.14, 0.586, 0.48, 0.44, 0.025, 0.99)
  bank(0, 0.855, 0.56, 0.51, 0.52, 0.028, 0.99)
  bank(2, 0.52, 0.72, 0.74, 0.37, 0.036, 1)
  bank(0, 0.08, 0.75, 0.62, 0.62, 0.059, 1)
  bank(1, 0.94, 0.72, 0.61, 0.58, 0.055, 1)
  c.globalAlpha = 1
  c.fillStyle = gradient(c, 0, h * 0.66, 0, h, '#1d5daa00', '#163f7641', '#071e42e8')
  c.fillRect(0, 0.66 * h, w, 0.34 * h)
}
export function orbits(c: Pen, w: number, h: number, t: number) {
  c.save()
  c.translate(w * 0.52, h * 0.54)
  c.rotate(-0.16)
  const r = Math.min(w * 0.46, h * 0.86)
  for (let i = 0; i < 3; i++) {
    const rx = r * (1 + i * 0.13),
      ry = r * (0.415 + i * 0.047)
    const a = Math.PI * (1.08 + 0.12 * i)
    ring(c, 0, 0, rx, ry, '#c8edff26', 0.8, a - 0.55, a + 3.5)
    const p = a + 0.03 + t * 0.008
    star(c, rx * Math.cos(p), ry * Math.sin(p), i === 0 ? 6 : 4, '#fff3c4')
    star(c, rx * Math.cos(p + 1.9), ry * Math.sin(p + 1.9), 5, '#fff3c4')
    ring(c, 0, 0, rx, ry, '#d9f8ff29', 0.7, 0.32, TAU * 0.39)
  }
  c.restore()
}
