import { butterfly, shape } from './butterfly'
import { loom, demoWing, pilot } from './stitch'
import { dart, dot, ease, gate, glow, line, mix, random, sat, star, type Pen } from './art'
import { END, type Wind } from './physics'
import { orbits, sky } from './sky'

function stream(c: Pen, points: number[], t: number, r: number, white = false) {
  if (points.length < 4) return
  const end = points.length - 2
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const bands = white ? ['#d0ebff2b', '#e4f4ff48', '#fffbe6e0'] : ['#0e70d426', '#0179ed5c', '#43caffd6']
  for (let j = 0; j < 3; j++) line(c, bands[j], r * [3.8, 1.9, 0.5][j], ...points)
  for (let j = 0; j < 7; j++) {
    c.beginPath()
    const k = (j - 3) / 3
    for (let i = 0; i <= end; i += 2) {
      const x = points[i]
      const u =
        k * (0.78 + 0.26 * Math.sin(x * 0.018 + j * 4 + t * 1.75)) + 0.32 * Math.cos(x * 0.021 + t * 2 - j)
      const y = points[i + 1] + r * u
      if (i === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.strokeStyle = white ? (j % 2 ? '#fffffff2' : '#fff1c783') : j % 2 ? '#53e1fff0' : '#e2faffc9'
    c.lineWidth = j === 3 ? 1.9 : 1
    c.stroke()
  }
  const n = Math.min(65, Math.floor(points.length * 0.34))
  for (let j = 0; j < n; j++) {
    const p = (((random(j + 25) + t * (0.08 + 0.07 * random(j + 3))) % 1) * end) / 2
    const u = Math.floor(p) * 2
    const x = mix(points[u], points[u + 2], p % 1)
    const y = mix(points[u + 1], points[u + 3], p % 1) + r * (random(j + 3) - 0.5) * 3
    if (j % 9 === 0) star(c, x, y, 3 + 2 * random(j + 23))
    else dot(c, x, y, random(j + 782) * 1.6 + 0.48, white ? '#ffeeb3' : '#a4f5ff')
  }
  c.restore()
}

const example = loom({ input: pilot(0.28), prior: demoWing(), demo: true })
const homeWings = example.stitches.map(s => shape(example, s))
export function invitation(c: Pen, w: number, h: number, time: number, wind: Wind) {
  const mobile = w / h < 0.86
  sky(c, w, h, time, 0)
  orbits(c, w, h, time)
  const size = Math.min(w * (mobile ? 0.49 : 0.25), h * 0.455)
  const x = w * (mobile ? 0.432 : 0.487),
    y = h * (mobile ? 0.512 : 0.533) + Math.sin(time * 1.2) * h * 0.008
  const px = mobile ? 0.805 : 0.765,
    gy = mobile ? 0.509 : 0.492
  const ringSize = Math.min(h * 0.104, w * 0.105)
  const ribbon: number[] = [],
    wake: number[] = []
  for (let i = 0; i <= 220; i++) {
    const u = i / 220
    const xx = (u * 1.12 - 0.06) * w
    const a = sat((xx - x) / (px * w - x))
    const q = Math.floor(END * sat(0.1 + u * 0.5))
    const follow =
      mix(y + h * 0.085, h * gy, ease(a)) +
      (0.5 - wind[q]) * h * (mobile ? 0.05 : 0.082) +
      Math.sin(14 * u + time * 0.57) * h * 0.018
    const yy = mix(follow, h * (gy - (xx / w - px) * 0.46), ease((a - 0.5) * 2))
    ribbon.push(xx, yy)
    if (xx < x) wake.push(xx, y + Math.sin(u * 10 - 1) * size * 0.1 + (x - xx) * 0.092)
  }
  const r = mobile ? 6 : 9
  stream(c, ribbon, time, r)
  stream(c, wake, time, r * 0.83, true)
  for (let i = 2; i >= 0; i--) {
    if (mobile && i > 1) continue
    const u = (px + (i === 0 ? 0 : i === 1 ? 0.112 : 0.176)) * w
    const v = h * (gy - (u / w - px) * 0.46)
    const d = ringSize * [1, 0.542, 0.29][i]
    c.save()
    c.globalAlpha = 1 - i * 0.24
    gate(c, u, v, d, i, time, false, false, true)
    gate(c, u, v, d, i, time, true, false, true)
    c.restore()
  }
  for (let j = 0; j < (mobile ? 2 : 3); j++) {
    const radius = size * (0.145 - j * 0.026)
    const u = x - size * (0.62 + 0.23 * j)
    c.save()
    c.translate(u, y + size * (0.18 - 0.15 * j + 0.05 * Math.sin(time * 2 + j)))
    c.rotate(0.5 + 0.22 * Math.sin(time * 1.3 + j))
    glow(c, 0, 0, radius * 1.7, '#e4fffda1')
    butterfly(c, homeWings[j], radius, radius, 0.16 + 0.83 * Math.sin(time * 5 + j * 2) ** 2)
    c.restore()
  }
  dart(c, x, y, size, -0.245 + Math.cos(time * 1.2) * 0.028, 0.57 + Math.sin(time * 1.2) * 0.18, time)
}
