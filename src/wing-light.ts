import { type Pen, ease, glow, gradient, line, mix, random, ring, sat, star, TAU } from './art'
import type { Stitch } from './stitch'

type Place = { x: number; y: number }
const blue = '#9dfaff',
  amber = '#ffd571'

// Each prominent highlight has a different silhouette. A single ripple
// marks a join, mirrored orbits celebrate a match and one moving needle
// binds a torn left wing. These effects run only after the actual hitstop.
export function foldLight(c: Pen, s: Stitch, span: number, radius: number, age: number, z: number) {
  const strong = s.perfect || s.clutch
  const p = sat(age / (strong ? 0.64 : 0.46))
  if (p >= 1) return
  const r = radius * (0.39 + 0.53 * ease(p * 1.85))
  c.save()
  c.globalAlpha *= 1 - ease((p - 0.52) / 0.48)
  const hue = s.clutch ? '#ff9824' : '#ffdd80'
  glow(c, 0, 0, 1.19 * r, hue + (strong ? '89' : '48'), 0.81 * r)
  ring(c, 0, 0, r, r, hue + '85', (strong ? 9 : 4) * z)
  ring(c, 0, 0, r, r, '#fff9cb', (strong ? 2.2 : 1.2) * z)
  if (s.perfect) {
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12 + p * 0.62
      ring(c, 0, 0, r * 1.056, r * 1.056, '#ffe59a', 1.5 * z, a + 0.06, a + 0.44)
      const x = r * Math.cos(a),
        y = r * Math.sin(a)
      line(c, '#fff5b5b0', 1.4 * z, x * 0.81, y * 0.81, x * 1.12, y * 1.12)
      star(c, x, y, (i % 3 ? 7 : 14) * z, '#fff7cd')
    }
    // Two symmetric paths pick up the exact horizontal alignment cue.
    const w = mix(r, span * 0.995, ease(p * 2.4))
    for (const side of [-1, 1]) {
      c.save()
      c.scale(side, 1)
      c.rotate(-0.22 - 0.18 * Math.sin(p * Math.PI))
      const h = r * 0.56
      const a = p * 3.65 - 1.84
      ring(c, 0, 0, w, h, '#ffe99796', z)
      ring(c, 0, 0, w, h, '#ffd76c57', 6 * z, a - 1.25, a)
      ring(c, 0, 0, w, h, '#fff9da', 2.4 * z, a - 0.72, a)
      for (let i = 0; i < 6; i++) {
        const b = a - i * 0.167
        const x = w * Math.cos(b),
          y = h * Math.sin(b)
        if (!i) glow(c, x, y, z * 43, '#ffdf70ef')
        star(c, x, y, z * (i ? 8 - i : 21), '#fffdee')
      }
      c.restore()
    }
  } else if (s.clutch) {
    // Sweep from the right-hand stray star to the repaired blue side.
    const theta = -0.18 + ease(p * 1.45) * 3.95
    c.rotate(-0.18)
    const w = span * (0.68 + 0.32 * ease(p * 2.2))
    const h = r * 1.035
    for (let j = 0; j < 3; j++) {
      const swell = 1 - j * 0.046
      const b = theta - j * 0.145
      ring(c, 0, 0, w * swell, h * swell, j === 2 ? blue : '#ffb543', z * (j ? 1.8 : 5), b - 2.53, b)
      ring(c, 0, 0, w * swell, h * swell, '#fff7bc', z * 1.7, b - 1.38, b)
    }
    for (let j = 0; j < 15; j++) {
      const a = theta - 0.164 * j
      const x = w * Math.cos(a),
        y = h * Math.sin(a)
      if (j === 0) glow(c, x, y, z * 60, '#ffac39ff')
      star(c, x, y, z * (j ? 10 - 0.45 * j : 30), j % 2 ? '#ffe077' : '#fff8cf')
    }
  }
  c.restore()
}

// Evaluate the same flight curve at earlier instants, so the threads stay
// attached on seeks, at low refresh rates and when the game is replayed.
export function wake(c: Pen, place: (time: number) => Place, t: number, width: number, seed: number) {
  if (t <= 0 || t >= 1 || width < 0.3) return
  c.save()
  c.globalAlpha *= ease(t * 6) * (1 - ease((t - 0.84) / 0.16))
  const steps = 12
  const points = Array.from({ length: steps + 1 }, (_, j) => place(Math.max(0, t - 0.32 * (1 - j / steps))))
  const first = points[0],
    last = points[steps]
  for (const side of [-1, 1]) {
    const tint = side < 0 ? blue : amber
    const ink = gradient(c, first.x, first.y, last.x, last.y, tint + '00', tint + 'a0', '#fff9de')
    const path: number[] = []
    for (const [j, { x, y }] of points.entries()) {
      const u = j / steps
      const dx = Math.sin(u * Math.PI) * width * (3 + 4 * Math.sin(9 * u - t * 10))
      path.push(x + side * dx, y - side * dx * 0.48)
      if (j % 2 === 0 && u > 0 && u < 1) {
        const sparkle = random(seed * 57 + j + side * 13)
        star(
          c,
          x + side * (dx + width * 14 * sparkle),
          y + width * 8 * (sparkle - 0.5),
          width * (1 + sparkle * 3.5) * u,
          tint
        )
      }
    }
    line(c, ink, 1.35 * width, ...path)
  }
  c.restore()
}

// The curtains run along the outer sky and over the top of the field.
// The central part of the playfield is left clear, including on phones.
export function streamers(c: Pen, w: number, h: number, t: number, strength: number) {
  if (strength <= 0) return
  c.save()
  c.globalAlpha *= strength
  const narrow = w < h
  const d = Math.min(w, h)
  for (const side of [-1, 1]) {
    c.save()
    if (side === 1) {
      c.translate(w, 0)
      c.scale(-1, 1)
    }
    const ink = side < 0 ? '#6bf4ff' : '#ffcd75'
    const edge = narrow ? w * 0.081 : Math.min(w * 0.21, Math.max(w * 0.09, w / 2 - h * 0.545))
    c.fillStyle = gradient(c, 0, 0, edge * 1.15, 0, side < 0 ? '#4259c578' : '#ae589f68', '#583caa00')
    c.fillRect(0, 0, edge * 1.15, h)
    const silk = gradient(c, 0, h * 0.82, 0, h * 0.075, ink + '00', ink + 'a3', '#fff9e100')
    const bend = Math.cos(t * 1.45 + side) * 0.1
    for (let j = 0; j < 7; j++) {
      const offset = j * 0.048
      c.beginPath()
      c.moveTo(-edge * 0.25, h * (0.9 - offset))
      c.bezierCurveTo(
        edge * (0.48 + bend + offset),
        0.57 * h,
        -edge * (0.16 + bend),
        h * (0.22 - offset * 0.25),
        w * (0.58 - offset),
        -0.04 * h
      )
      c.strokeStyle = silk
      c.lineWidth = j === 2 ? d * 0.014 : j % 2 ? 1.5 : 0.75
      c.globalAlpha = strength * (j === 2 ? 0.25 : 0.77)
      c.stroke()
    }
    for (let i = 0; i < 9; i++) {
      const u = (t * (0.19 + 0.17 * random(23 + i)) + random(i + 82)) % 1
      const x = edge * (0.89 * random(i + 312) + 0.07 * Math.sin(t + i))
      const y = h * (0.85 - u * 0.73)
      c.globalAlpha = strength * Math.sin(Math.PI * u) ** 2
      line(c, ink + '8a', 1.2, x, y, x - edge * 0.07, y + d * 0.064)
      star(c, x, y, d * (i % 3 ? 0.004 : 0.009), i % 2 ? '#fffdf3' : ink)
    }
    c.restore()
  }
  c.restore()
}

// Launch in pairs from the center, staggering their depth to avoid a
// pile-up at the portal. The last visible position is inside the opening.
export function flightPath(w: number, h: number, size: number, j: number, count: number) {
  const rank = (j + 0.5) / count - 0.5
  const depth = Math.abs(rank * 2)
  const start = 0.34 + 0.27 * depth + (rank > 0 ? 0.033 : 0)
  const row = (j % 2 ? 1 : -1) * (w < h ? 0.046 : 0.055)
  const path = (v: number) => {
    const u = ease(v)
    const fan = Math.sin(Math.PI * v)
    return {
      x: w * 0.5 + mix(w * rank * 0.94, size * rank * 0.53, u) + fan * rank * w * 0.07,
      y: h * mix(0.662 + 0.077 * depth + row, 0.335, u) - h * fan * (0.041 + 0.09 * depth)
    }
  }
  return { rank, start, path }
}
