import {
  type Pen,
  dart,
  gate,
  glow,
  gradient,
  line,
  label,
  sat,
  ease,
  mix,
  poly,
  random,
  star,
  dot,
  ring,
  TAU
} from './art'
import { sky, orbits } from './sky'
import { HZ, END } from './physics'
import {
  type Loom,
  type Stitch,
  type Pattern,
  type Jewel,
  BLUE,
  HITSTOP,
  harmonyBonus,
  PERFECT_BONUS,
  forecast,
  predicted,
  fraction
} from './stitch'
import { butterfly, shape, sparks } from './butterfly'
import { tr } from './ui'
import { releaseCue } from './wing-cue'
import { flightPath, foldLight, streamers, wake } from './wing-light'

function layout(w: number, h: number) {
  const narrow = w / h < 0.86
  const top = h * (narrow ? 0.207 : 0.192),
    length = h * (narrow ? 0.532 : 0.578)
  const width = Math.min(w * (narrow ? 0.452 : 0.393), h * 0.57)
  return { top, length, width, narrow, cx: w / 2, unit: Math.max(0.63, Math.min(1.4, h / 830, w / 980)) }
}
type Field = ReturnType<typeof layout>
function silk(c: Pen, pts: number[], blue: boolean, t: number, r: number, red = false, tension = 0) {
  if (pts.length < 4) return
  const base = red ? '#f43b32' : blue ? '#0463dd' : '#dd7410'
  const light = red ? '#ff8e77' : blue ? '#53efff' : '#ffcd4a'
  c.save()
  c.lineCap = c.lineJoin = 'round'
  const x = pts.at(-2)!,
    y = pts.at(-1)!
  const fill = gradient(c, 0, pts[1], 0, y, base + '18', light + '52', base + '19')
  poly(c, fill, ...pts, pts[0], y)
  for (let j = 1; j <= 9; j++) {
    const a = j / 10
    c.beginPath()
    for (let k = 0; k < pts.length; k += 2)
      c.lineTo(mix(pts[0], pts[k], a) + Math.sin(pts[k + 1] * 0.02 + t * 2 + a * 4) * r * 0.7, pts[k + 1])
    c.lineWidth = 0.85
    c.strokeStyle = j % 2 ? light + '66' : '#f4ffff56'
    c.stroke()
  }
  line(c, base + '2c', 4 * r, ...pts)
  line(c, base + 'ba', 1.65 * r, ...pts)
  line(c, light, r, ...pts)
  line(c, '#fffdee', r * 0.38, ...pts)
  for (const side of [-1, 1]) {
    const thread = pts.map((n, j) =>
      j % 2 === 0
        ? n + side * r * (1.32 - 0.6 * tension + (1 - tension) * 0.92 * Math.sin(t * 4 + j * 0.07 + side))
        : n
    )
    line(c, light, 1.12, ...thread)
  }
  for (let j = 0; j < 30; j++) {
    const k = 2 * Math.floor(((random(j + 282) + t * 0.34) % 1) * pts.length * 0.5)
    const u = pts[k] + (random(j + 113) - 0.5) * r * 5
    if (j % 6 === 0) star(c, u, pts[k + 1], 3.3)
    else dot(c, u, pts[k + 1], 1.25, light)
  }
  glow(c, x, y, (5 + 3 * tension) * r, light + 'b0')
  if (tension > 0) {
    const end = Math.max(0, pts.length - 54)
    const shine = gradient(c, pts[end], pts[end + 1], x, y, '#fff6a000', '#fffaba9a', '#ffffff')
    line(c, shine, r * (0.3 + 0.55 * tension), ...pts.slice(end))
    for (let k = 0; k < 3; k++) {
      const d = 2 * Math.floor(((t * 2.2 + k / 3) % 1) * (pts.length - end) * 0.5) + end
      star(c, pts[d], pts[d + 1], r * tension * (1.6 + k * 0.35), '#fff8c5')
    }
  }
  c.restore()
}
function pickup(c: Pen, x: number, y: number, hitX: number, r: number, age: number, blue: boolean) {
  const p = sat(age / 0.28)
  const tint = blue ? '#9cf9ff' : '#ffe18a'
  c.save()
  c.globalAlpha *= 1 - p * p
  glow(c, x, y, r * (5.5 - 2 * p), tint + 'ab')
  ring(c, x, y, r * (1 + 3 * p), r * (1 + 3 * p), tint, 2.7 * (1 - p))
  const tx = mix(x, hitX, ease(p * 1.6))
  const ty = y - r * 0.8 * Math.sin(p * Math.PI)
  line(c, gradient(c, x, y, tx, ty, tint + '00', '#fffef1'), r * 0.28, x, y, tx, ty)
  star(c, tx, ty, r * (2.25 - p), '#fffffa')
  for (let k = 0; k < 7; k++) {
    const a = (TAU * k) / 7 + 0.5
    const d = r * (1.2 + 3.6 * ease(p)) * (0.8 + 0.5 * random(k))
    star(c, tx + Math.cos(a) * d, ty + Math.sin(a) * d, r * (0.58 - 0.37 * p), k % 2 ? tint : '#fff')
  }
  c.restore()
}

function snap(c: Pen, x: number, y: number, cx: number, age: number, z: number) {
  const p = sat(age / 0.36)
  c.save()
  c.globalAlpha *= 1 - p * p
  const u = mix(x, cx, ease(p) * 0.87)
  const v = y + Math.sin(p * TAU) * 23 * z
  const points = []
  for (let i = 0; i <= 25; i++) {
    const t = i / 25
    points.push(mix(x, u, t), mix(y, v, t) + Math.sin(t * 15 - p * 11) * 12 * p * z)
  }
  line(c, '#ff8974', 3 * z, ...points)
  star(c, u, v, z * (23 - 15 * p), '#ffedd7')
  for (let k = 0; k < 14; k++) {
    const a = (k * TAU) / 14,
      d = z * (12 + ease(p) * 94) * (0.65 + random(k))
    line(
      c,
      k % 2 ? '#ffceb0' : '#ff7256',
      2 * z,
      x + d * Math.cos(a),
      y + d * Math.sin(a),
      x + 1.2 * d * Math.cos(a),
      y + 1.2 * d * Math.sin(a)
    )
  }
  c.restore()
}
function jewel(
  c: Pen,
  x: number,
  y: number,
  r: number,
  t: number,
  blue: boolean,
  caught: boolean,
  will: boolean,
  stray = false
) {
  const bright = blue ? '#74ffff' : '#ffdc56',
    dark = blue ? '#0350b7' : '#b7540e'
  c.save()
  c.translate(x, y)
  const pulse = 0.5 + 0.5 * Math.cos(t * 5)
  if (caught || will) {
    glow(c, 0, 0, r * (caught ? 4 : 2.4), bright + 'c5')
    ring(c, 0, 0, r * 1.54, r * 1.54, caught ? '#fffef4' : '#faffff97', caught ? 2 : 1)
  }
  if (blue) {
    const col = stray ? '#ffda79' : '#88feff'
    for (let j = 0; j < 4; j++) {
      const a = (TAU * j) / 4 + t * (stray ? -1.65 : 0.9)
      ring(c, 0, 0, r * (2 + 0.18 * pulse), r * (2 + 0.18 * pulse), col, 2.1, a, a + 1.13)
    }
    if (stray) for (const s of [-1, 1]) star(c, s * r * 2.25, -r * 0.7, r * 0.43, '#fff3b5')
  }
  glow(c, 0, 0, r * 2.4, dark + 'bf')
  const n = blue ? 4 : 5
  c.rotate(0.09 * Math.cos(t * 2))
  const points: number[] = []
  for (let j = 0; j < 2 * n; j++) {
    const a = (TAU * j) / (2 * n)
    const d = (j % 2 ? 0.46 : 1) * r
    points.push(Math.sin(a) * d, -Math.cos(a) * d)
  }
  poly(c, dark, ...points)
  c.lineJoin = 'round'
  c.lineWidth = 4.2
  c.strokeStyle = dark
  c.stroke()
  for (let j = 0; j < points.length; j += 2) {
    const k = (j + 2) % points.length
    poly(
      c,
      j % 4 ? bright : caught ? '#ffffff' : blue ? '#a5edff' : '#fff6a0',
      0,
      0,
      points[j],
      points[j + 1],
      points[k],
      points[k + 1]
    )
  }
  line(c, '#ffffef', 1.3, ...points, ...points.slice(0, 2))
  if (caught) {
    star(c, 0, 0, r * 0.86)
    star(c, r * 1.18, -r * 0.93, r * (0.43 + 0.22 * pulse))
  }
  c.restore()
}
function crease(c: Pen, a: Field, g: Pattern, t: number, ready: boolean, land: number, late: boolean) {
  const { cx, top, length: L, unit: z } = a
  const y = top + L * fraction(g, g.open),
    end = top + L,
    cy = (end + y) / 2
  const r = (end - y) * 0.47
  for (const side of [-1, 1]) {
    const fill = gradient(
      c,
      cx,
      top,
      cx + side * L * 0.25,
      top,
      side < 0 ? '#80ddff35' : '#ffdb7f20',
      '#caefff00'
    )
    poly(c, fill, cx, top - L * 0.12, cx, top + 1.14 * L, cx + side * L * 0.25, top + 0.49 * L)
  }
  line(c, '#84eaff48', 11 * z, cx, top, cx, end)
  line(c, '#134894a3', 4 * z, cx, top, cx, end)
  line(c, '#ecffff', 1.8 * z, cx, top, cx, end)
  for (let j = 0; j <= 24; j++) {
    const yy = top + (L * j) / 24,
      d = (j % 4 ? 3 : 6) * z
    line(c, '#f1ffffa0', 1, cx - d, yy, cx + d, yy)
  }
  star(c, cx, top, 13 * z)
  glow(c, cx, top, 37 * z, '#d4ffff8a')
  glow(c, cx, cy, r * 2.25, ready ? '#ffd86fa8' : '#15519798')
  gate(c, cx, cy, r, g.i, t, false, ready, true)
  gate(c, cx, cy, r, g.i, t, true, ready, true)
  const ink = late ? '#ff6247' : ready ? '#ffda4e' : '#87fcff'
  line(c, '#104788ad', 10 * z, cx, y, cx, end)
  line(c, ink, 5.1 * z, cx, y, cx, end)
  for (const yy of [y, end]) {
    line(c, '#fff9d0', 2, cx - 11 * z, yy, cx + 11 * z, yy)
    star(c, cx, yy, 9 * z)
  }
  if (land > g.start) {
    const py = top + L * Math.min(1.11, fraction(g, land))
    glow(c, cx, py, 34 * z, ink + 'bd')
    dot(c, cx, py, z * 9, '#073a71')
    ring(c, cx, py, z * 12, z * 12, ink, 2)
    star(c, cx, py, z * 10, '#ffffff')
    for (const s of [-1, 1])
      poly(c, ink, cx + s * 14 * z, py, cx + s * 23 * z, py - 6 * z, cx + s * 23 * z, py + 6 * z)
  }
}
function field(c: Pen, l: Loom, idx: number, t: number, g: Pattern, a: Field, compare?: Loom) {
  const { top, length: L, width: W, cx, narrow, unit: z } = a
  const y = (tick: number) => top + fraction(g, tick) * L
  const f = l.frames[idx]
  const active = idx > g.start
  const dist = active ? f.y : 0
  const px = cx + W * dist,
    py = active ? y(idx) : top
  const late = active && f.land > g.end
  const ready = active && (f.release >= 0 ? f.inZone : releaseCue(g, f))
  const aligned = ready && harmonyBonus(l, g, f) === PERFECT_BONUS
  const other = l.prior[g.i]
  const blueEnd = g.broken ? g.link.tick : other.tick
  const tail = (tick: number) => {
    if (!g.broken) return l.ghost[tick]
    const u = fraction(g, tick) / fraction(g, blueEnd)
    return (
      l.ghost[tick] * 0.24 +
      (0.22 + 0.024 * Math.sin(t * 17 + u * 22) + 0.014 * Math.sin(t * 9 + u * 47)) * Math.sin(u * 1.9)
    )
  }
  const curve = (from: number, to: number, x: (tick: number) => number) => {
    const pts = [cx, y(from)]
    for (let j = from + 2; j < to; j += 2) pts.push(x(j), y(j))
    pts.push(x(to), y(to))
    return pts
  }
  const bx = (tick: number) => cx - W * tail(tick)
  const bFrom = g.broken ? g.start : other.start
  const q = Math.min(blueEnd, Math.max(bFrom, idx))
  // Show a thin, unlit outline of the inherited wing, then illuminate its tape in real time.
  c.save()
  c.setLineDash([3, 5])
  line(c, '#88eaffcf', 1.8 * z, ...curve(bFrom, blueEnd, bx))
  c.restore()
  if (q > bFrom) silk(c, curve(bFrom, q, bx), true, t, 5.1 * z)
  const tip = g.broken ? blueEnd : g.tip
  const link = g.link
  const lx = cx + link.x * W,
    ly = y(link.tick)
  c.save()
  c.setLineDash([3, 6])
  c.lineDashOffset = -t * 22
  line(c, '#7dffffc7', 1.7, bx(tip), y(tip), lx, ly)
  c.restore()
  if (!g.broken) {
    const x = bx(tip),
      ty = y(tip)
    const d = (aligned ? 25 : 15 + 2 * Math.cos(7 * t)) * z
    const ink = aligned ? '#ffe18a' : '#bcffff'
    glow(c, x, ty, d * 2.5, ink + 'a2')
    ring(c, x, ty, d, d, ink, 1.8 * z)
    if (aligned) {
      const mirror = 2 * cx - x
      // Light both tips and the full horizontal crease on the exact scoring cue.
      const beam = gradient(c, x, ty, mirror, ty, '#baffff', '#ffe293', '#fffdea', '#ffc454')
      line(c, '#ffb52c44', 9 * z, x, ty, mirror, ty)
      line(c, beam, 2.7 * z, x, ty, mirror, ty)
      for (const side of [-1, 1]) {
        const flare = cx + side * (cx - x) * (0.22 + 0.53 * ((t * 1.7) % 1))
        glow(c, flare, ty, 18 * z, '#ffd15bcd')
        star(c, flare, ty, 7 * z, '#ffffe7')
      }
      ring(c, mirror, ty, d, d, '#ffeb9b', 2 * z)
      star(c, mirror, ty, d * 0.77)
    }
  }
  star(c, bx(tip), y(tip), (aligned ? 19 : 12) * z, aligned ? '#fff1ad' : '#bdffff')
  if (q > bFrom && q < blueEnd) {
    if (!g.broken) dart(c, bx(q), y(q), 57 * z, Math.atan2(L / (g.end - g.start), bx(q) - bx(q - 1)), 0.24, t)
    else star(c, bx(q), y(q), 14 * z)
  }
  if (g.broken) {
    for (let j = 0; j < 4; j++)
      star(c, bx(tip) + Math.sin(t + j * 3) * j * 5, y(tip) + j * 9, 6 - j, '#9affff')
  }
  if (active && f.origin >= 0) {
    silk(
      c,
      curve(f.origin, idx, j => cx + l.frames[j].y * W),
      false,
      t,
      (5 + dist * 2) * z,
      late,
      !late && f.release < 0 ? dist : 0
    )
    c.save()
    c.setLineDash([7 * z, 6 * z])
    c.lineDashOffset = -t * 35
    const pts = [px, py]
    for (let j = idx + 3; j < f.land; j += 3) {
      const u = fraction(g, j)
      pts.push(cx + W * forecast(f, j), top + L * Math.min(1.11, u))
    }
    pts.push(cx, top + L * Math.min(1.11, fraction(g, f.land)))
    line(c, late ? '#ac3727b8' : '#69422085', 4 * z, ...pts)
    line(c, late ? '#ff9172' : ready ? '#fff9ab' : '#fff9df', 2.3 * z, ...pts)
    c.restore()
  }
  if (compare && active) line(c, '#ff84dc', 2, ...curve(g.start, idx, k => cx + W * compare.frames[k].y))
  crease(c, a, g, t, ready, active && f.origin >= 0 ? f.land : 0, late)
  if (active) {
    const snapped = Math.max(f.snap, f.early)
    if (snapped >= 0 && idx - snapped < HZ * 0.36)
      snap(c, cx + l.frames[snapped].y * W, y(snapped), cx, (idx - snapped) / HZ, z)
  }
  function draw(s: Jewel, bit: number) {
    const x = cx + W * s.x,
      yy = y(s.tick),
      blue = bit === BLUE
    const caught = active && !!(f.caught & bit)
    const past = active && idx > s.tick && !caught
    const will = active && f.inZone && predicted(f, s)
    const r = (blue ? 16 : s.value >= 230 ? 15 : 11) * z
    c.save()
    if (past) c.globalAlpha = 0.28
    jewel(c, x, yy, r, t, blue, caught, will, blue && g.broken)
    if (caught && idx - s.tick < HZ * 0.28)
      pickup(c, x, yy, cx + l.frames[s.tick].y * W, r, (idx - s.tick) / HZ, blue)
    if (!blue && s.value >= 230) star(c, x + r, yy - r, r * 0.5, '#ffe589')
    if (blue && !narrow && !past && cx > W * 1.3) {
      line(c, gradient(c, x, yy, cx + W, yy, '#a2feff00', '#a2feffb0'), 1, x + r * 2.4, yy, cx + W * 0.97, yy)
      c.shadowColor = '#042452'
      c.shadowBlur = 6
      label(
        c,
        g.broken ? tr('STRAY STAR', '断翼孤星') : tr('BLUE STAR', '共生蓝星'),
        cx + W * 1.01,
        yy,
        12 * z,
        '#d6ffff',
        'left',
        700,
        1.4
      )
    }
    c.restore()
  }
  g.gold.forEach((s, i) => draw(s, 1 << i))
  draw(link, BLUE)
  if (!narrow) {
    const d = Math.min(cx * 0.76, W * 1.01)
    for (const side of [-1, 1]) {
      const x = cx + side * d
      const text =
        side < 0
          ? g.broken
            ? tr('BROKEN WING', '待补左翼')
            : tr('LEFT WING', '前人 · 左翼')
          : tr('YOUR WING', '你的右翼')
      label(c, text, x, top, 12 * z, side < 0 ? '#99f3ff' : '#fff0ba', 'center', 650, 1.8)
      star(c, x, top + 18 * z, 5 * z)
    }
  }
  glow(c, px, py, 50 * z, late ? '#ff4b30ee' : '#ffcb519e')
  const turn = Math.max(g.start, idx - 5)
  const pitch = dist > 0 ? Math.atan2(y(idx) - y(turn), (dist - l.frames[turn].y) * W) : 0.25
  const size = Math.min(86 * z, W * 0.3)
  dart(c, px, py, size, pitch, 0.3 + 0.35 * dist, t, -1, true)
}
function fold(c: Pen, a: Field, l: Loom, s: Stitch, time: number, preview?: () => void) {
  const { cx, top, width: W, length: L, unit: z } = a
  const g = l.patterns[s.i]
  const y = (tick: number) => top + fraction(g, tick) * L
  const base = (y(s.tick) + y(s.start)) / 2
  const paired = !!s.relay
  const p = ease(time / 0.275)
  const exit = sat((time - 0.285) / 0.565)
  const departure = (u: number) => ({
    x: cx - ease(u) * W * 0.83,
    y: mix(base, top + L * 0.49, p) - L * u ** 1.7 * 0.65
  })
  const { x, y: cy } = departure(exit)
  c.save()
  if (time < 0.275) {
    c.save()
    c.globalAlpha *= 1 - p
    crease(c, a, g, time, s.closed, s.tick, !s.closed)
    glow(c, cx, y(s.tick), W * 0.58, paired ? '#fff6bba0' : '#fbc67d83')
    c.restore()
  }
  if (paired) wake(c, departure, exit, z * (s.perfect || s.clutch ? 2.8 : 1.75), s.i)
  const turn = () => {
    c.translate(x, cy)
    c.rotate(-Math.sin(exit * TAU) * 0.19)
  }
  if (paired && preview) c.save()
  if (!paired) preview?.()
  turn()
  if (paired) {
    const size = 1 - 0.91 * ease(exit)
    const flap = Math.sin(Math.max(0, time - 0.03) * 10.8)
    const angle = p * (0.17 + 0.99 * flap * flap)
    const alpha = 1 - ease((exit - 0.65) * 3)
    c.globalAlpha *= alpha
    foldLight(c, s, W * size, Math.min(W * 0.97, L * 0.535) * size, time, z)
    glow(c, 0, 0, W * 0.88, '#83ffff66')
    sparks(c, W, Math.min(1, time * 1.17), s.rescue)
    if (preview) {
      c.restore()
      preview()
      turn()
      c.globalAlpha *= alpha
    }
    butterfly(
      c,
      shape(l, s),
      W * mix(1, 0.81, p) * size,
      mix(y(s.tick) - y(s.start), Math.min(W * 0.93, L * 0.76), p) * size,
      angle,
      p,
      exit * 0.21
    )
  } else {
    const v = sat(time / 0.56)
    c.globalAlpha *= 1 - v * v
    for (const side of [-1, 1]) {
      const j = side < 0 ? l.prior[s.i] : s
      const pts: number[] = []
      for (let k = j.start; k <= j.tick; k += 2) {
        const u = (k - j.start) / (j.tick - j.start)
        const r = side < 0 ? l.ghost[k] : l.frames[k].y
        pts.push(side * W * (r * (1 - ease(v)) + 0.32 * v * Math.sin(u * Math.PI)), y(k) - base + v * L * 0.3)
      }
      silk(c, pts, side < 0, time, z * 4, !s.solo)
    }
    for (let j = 0; j < 30; j++) {
      star(
        c,
        (random(j) - 0.5) * W * 1.5 * v,
        L * (random(j + 300) - 0.55 + v * 0.41),
        z * 6,
        s.solo ? '#ffec85' : '#ffac96'
      )
    }
  }
  c.restore()
}

function finale(c: Pen, w: number, h: number, l: Loom, t: number, p: number) {
  const narrow = w < h
  const flock = l.stitches.filter(s => s.relay)
  if (!flock.length) return
  // Unfurl the crown as the last score callout clears the sky.
  const unfurl = ease((p - 0.285) / 0.112)
  const cx = w * 0.5,
    cy = h * mix(0.388, 0.356, unfurl)
  const k = ease(p * 4.4)
  const size = Math.min(h * 0.165, w * 0.18) * (0.56 + 0.14 * k + 0.3 * unfurl)
  c.save()
  c.globalAlpha = k
  const burst = ease((p - 0.54) * 2.3)
  glow(c, cx, cy, size * 3.25, '#ffedb59d')
  for (let i = 0; i < 36; i++) {
    const a = (i * TAU) / 36 + t * 0.04
    const radius = size * (2 + random(i) * 3) * k
    const dx = Math.cos(a),
      dy = Math.sin(a)
    const x = cx + dx * radius,
      y = cy + dy * radius
    const hue = i % 2 ? '#ffe9a4' : '#a6f6ff'
    if (i % 3 === 0) {
      const light = gradient(c, cx, cy, x, y, hue + '53', hue + '21', hue + '00')
      poly(c, light, cx, cy, x - dy * size * 0.39, y + dx * size * 0.39, x, y)
    }
    line(c, hue + '73', 1.35, cx + dx * size, cy + dy * size, x, y)
    const d = mix(size, radius, (random(i + 90) + p * 1.74) % 1)
    star(c, cx + dx * d, cy + dy * d, size * (i % 3 ? 0.027 : 0.055), '#fffbcc')
  }
  // A pair of tilted rings frame the gate like the original two wing tips.
  for (const side of [-1, 1]) {
    c.save()
    c.translate(cx, cy)
    c.rotate(side * (0.63 + 0.15 * Math.sin(t * 3)))
    const r = size * (1.7 + 0.45 * burst),
      start = -1.9 + p * 4
    ring(c, 0, 0, r, size * 0.78, side < 0 ? '#aeffff9e' : '#ffe098b5', 1.6)
    ring(c, 0, 0, r, size * 0.78, '#fffad8', 2.4, start, start + 0.78)
    star(c, r * Math.cos(start), size * 0.78 * Math.sin(start), size * 0.085, '#fffade')
    c.restore()
  }
  gate(c, cx, cy, size, 8, t, false, true)
  // The joint tapestry goes taut, then breaks into the actual nine (or fewer) folds.
  for (let j = 0; j < 20 && p < 0.68; j++) {
    const points: number[] = []
    for (let n = 0; n <= 80; n++) {
      const u = n / 80
      points.push(
        u * w,
        h *
          (0.69 +
            0.055 * Math.cos(j * 0.33 + u * 10 + t * 4) * (1 - k) +
            0.003 * j +
            0.045 * Math.sin(u * 7 + j * 0.09))
      )
    }
    c.globalAlpha = k * (1 - ease((p - 0.34) * 3)) * 0.68
    line(c, j < 10 ? '#69f6ff' : '#ffe68e', 1.3, ...points)
  }
  c.globalAlpha = k
  for (let j = 0; j < flock.length; j++) {
    const s = flock[j]
    const { rank, path, start } = flightPath(w, h, size, j, flock.length)
    const v = sat((p - start) / 0.354)
    const { x, y } = path(v)
    const rise = ease((p - 0.025 * Math.abs(rank)) * 3.4)
    const scale =
      Math.min(w * (narrow ? 0.078 : 0.056), h * 0.086) *
      (0.74 + 0.26 * rise + 0.32 * Math.sin(v * Math.PI)) *
      (1 - 0.84 * v ** 2)
    if (v > 0.68) {
      // Only completed folds light a star on the gate's crown.
      const phi = -Math.PI / 2 + rank * 2.68
      const sx = cx + Math.cos(phi) * size * 1.18,
        sy = cy + Math.sin(phi) * size * 1.6
      c.save()
      c.globalAlpha *= ease((v - 0.68) / 0.31)
      glow(c, sx, sy, size * 0.165, '#ffcb64f0')
      star(c, sx, sy, size * 0.093, '#fff7c9')
      c.restore()
    }
    if (v >= 1) continue
    wake(c, path, v, Math.min(2.35, w / 435), j)
    c.save()
    c.globalAlpha *= 1 - ease((v - 0.81) / 0.19)
    c.translate(x, mix(h * (0.736 + 0.042 * Math.sin(rank * 7)), y, rise))
    c.rotate(-rank * 0.69 + Math.sin(t * 6 + j) * 0.18)
    glow(c, 0, 0, scale * 1.55, '#eaffff78')
    butterfly(c, shape(l, s), scale, scale * 0.96, 0.12 + Math.sin(t * 8 + j * 1.1) ** 2 * 0.82)
    c.restore()
  }
  gate(c, cx, cy, size, 8, t, true, true, true)
  glow(c, cx, cy, size * (0.86 + p * 1.2), '#fff1ac56')
  if (burst > 0) {
    c.globalAlpha *= burst
    glow(c, cx, cy, size * 1.7, '#fff5b3a7')
    star(c, cx, cy, size * (0.16 + 0.53 * burst), '#fffdec')
  }
  c.restore()
}
export function drawLoom(c: Pen, w: number, h: number, l: Loom, idx: number, compare?: Loom) {
  const f = l.frames[idx]
  const s = l.stitches[f.gates - 1]
  const a = layout(w, h)
  const g = l.patterns[f.gates]
  const age = s ? (idx - s.tick) / HZ : 0
  const p = !g && f.knots ? sat((age - 0.42) / ((END - s.tick) / HZ - 0.42)) : 0
  // Freeze the actual closure for six ticks. Input, replay, handoff and the
  // 36 s clock never pause or drop frames to pay for a hit.
  const frozen = s?.relay && idx - s.tick < HITSTOP
  const t = (frozen ? s.tick : idx) / HZ
  sky(c, w, h, t, t, false, ease(p))
  if (w < h) orbits(c, w, h, t)
  c.fillStyle = gradient(c, 0, 0, 0, h, '#04193618', '#10477a3c', '#04285e55', '#081e4b20')
  c.fillRect(0, 0, w, h)
  streamers(c, w, h, t, ease((t - l.patterns[6].start / HZ) * 1.24))
  if (frozen) {
    const beat = l.patterns[s.i]
    field(c, l, s.tick, t, beat, a, compare)
    glow(c, a.cx, a.top + fraction(beat, s.tick) * a.length, 126 * a.unit, '#fff5baed')
    return
  }
  const motion = age - (s?.relay ? HITSTOP / HZ : 0)
  c.save()
  if (s?.relay && motion < 0.29) {
    const impact = (1 - motion / 0.29) ** 2
    const scale = 1 + impact * (s.perfect ? 0.026 : 0.018)
    c.translate(
      a.cx + Math.sin(motion * 95) * impact * 2,
      a.top + a.length / 2 + Math.cos(motion * 91) * impact * 2
    )
    c.scale(scale, scale)
    c.translate(-a.cx, -a.top - a.length / 2)
  }
  const wait = g ? (g.start - idx) / HZ : Infinity
  const drawField = () => {
    if (!g || wait >= 0.85) return
    c.save()
    c.globalAlpha = s
      ? Math.max(ease((0.35 - wait) / 0.35), ease((0.85 - wait) / 0.6) * ease((motion - 0.24) / 0.35))
      : 1
    field(c, l, idx, t, g, a, compare)
    c.restore()
  }
  // Preview the next stars above the glow but behind the paper. From
  // the first playable tick onward all targets are in the foreground.
  if (s && motion < 0.85) {
    c.save()
    c.globalAlpha = g ? 1 - ease((-wait + 0.01) / 0.32) : 1 - ease((age - 0.53) / 0.43)
    fold(c, a, l, s, motion, wait > 0 ? drawField : undefined)
    c.restore()
    if (wait <= 0) drawField()
  } else drawField()
  c.restore()
  if (p > 0) finale(c, w, h, l, t, p)
}
export function handoffScene(c: Pen, w: number, h: number, t: number, l: Loom, age = 1, retrying = false) {
  sky(c, w, h, t, 0)
  orbits(c, w, h, t)
  const { width: W, cx, narrow, unit: z } = layout(w, h)
  const sample = l.patterns.find(p => !p.broken) ?? l.patterns[0]
  const a = l.prior[sample.i]
  const missingCount = l.patterns.filter(p => p.broken).length
  const y0 = h * (narrow ? 0.43 : 0.415)
  const span = h * (narrow ? 0.2 : 0.225)
  const flip = retrying ? 1 : ease(sat((age - 0.06) / 0.52))
  const side = Math.cos(flip * Math.PI)
  const wingEnd = sample.broken ? sample.link.tick : a.tick
  const leftPts: number[] = []
  const flipPts: number[] = []
  const mirrorPts: number[] = []
  for (let j = sample.start; j <= wingEnd; j += 2) {
    const u = fraction(sample, j)
    const offset =
      W *
      (sample.broken ? 0.41 * Math.sin(u * 3.13) + 0.035 * Math.sin(19 * u + 7 * t) : l.ghost[j]) *
      (narrow ? 0.6 : 0.64)
    const yy = y0 + span * u
    leftPts.push(cx - offset, yy)
    flipPts.push(cx + offset * side, yy)
    mirrorPts.push(cx + offset, yy)
  }
  const isBlue = flip >= 0.5
  if (Math.abs(side) > 0.04) {
    if (sample.broken) {
      c.save()
      c.setLineDash([5 * z, 5 * z])
      line(c, '#8ef5ffbb', 2.4 * z, ...leftPts)
      c.restore()
    }
    silk(c, sample.broken ? leftPts : flipPts, sample.broken || isBlue, t, 4.8 * z, false, isBlue ? 0 : 0.42)
  }
  const flash = Math.sin(flip * Math.PI)
  if (!retrying && flash > 0.02) {
    glow(c, cx, y0 + span * 0.5, W * (0.28 + 0.2 * flash), isBlue ? '#7ef7ff8c' : '#ffdb789c')
    star(c, cx, y0 + span * 0.5, (12 + 16 * flash) * z, '#fff7cc')
  }
  if (!sample.broken && flip > 0.5) {
    c.save()
    c.globalAlpha = ease((flip - 0.5) / 0.5) * 0.78
    c.setLineDash([6 * z, 6 * z])
    c.lineDashOffset = -t * 20
    line(c, '#ffe8a8', 2.2 * z, ...mirrorPts)
    c.restore()
  }
  line(c, '#dcffff', 2, cx, y0, cx, y0 + span)
  const x = cx + (narrow ? 0.34 : 0.36) * W
  const y = y0 + span * 0.43
  jewel(c, x, y, Math.min(18, w * 0.031), t, true, false, false, missingCount > 0)
  dart(
    c,
    cx + W * (narrow ? 0.25 : 0.28),
    y0 + span * 0.65,
    Math.min(W * (narrow ? 0.56 : 0.6), h * 0.24),
    -0.35,
    0.6,
    t,
    -1,
    true
  )
  // Show all nine inherited stitches on a subtle dark pill so missing wings stay crisp over clouds.
  const barY = y0 + span + (narrow ? 28 : 34) * z
  const railW = Math.min(w * 0.74, 332 * z)
  const padX = (narrow ? 18 : 22) * z
  const pillH = (narrow ? 28 : 32) * z
  const leftX = cx - railW / 2
  const gapX = railW / 8
  c.save()
  c.beginPath()
  c.roundRect(leftX - padX, barY - pillH / 2, railW + padX * 2, pillH, pillH / 2)
  c.fillStyle = '#072249ad'
  c.fill()
  c.lineWidth = 1
  c.strokeStyle = '#9fe7ff4d'
  c.stroke()
  c.restore()
  line(c, '#a5e5ff4a', 1.4, leftX, barY, leftX + railW, barY)
  for (let k = 0; k < l.patterns.length; k++) {
    const gx = leftX + gapX * k
    const reveal = retrying ? 1 : ease(sat((age - 0.05 - k * 0.022) / 0.2))
    const r = (narrow ? 7.4 : 8.8) * z * (0.76 + 0.24 * reveal)
    if (l.patterns[k].broken) {
      const pulse = 0.5 + 0.5 * Math.cos(t * 5.2 - k * 0.6)
      glow(c, gx, barY, r * (2.6 + 0.6 * pulse), '#ffd26ba6')
      dot(c, gx, barY, r * 1.05, '#2b2010cc')
      c.save()
      c.setLineDash([2.8 * z, 2.4 * z])
      ring(c, gx, barY, r * 1.15, r * 1.15, '#ffe082', 1.9 * z)
      c.restore()
      star(c, gx, barY, r * (0.78 + 0.16 * pulse), '#fff6c7')
    } else {
      const tint = reveal < 0.5 && !retrying ? '#ffcf61' : '#74f6ff'
      const fill = reveal < 0.5 && !retrying ? '#c96f14cc' : '#0872e8e0'
      glow(c, gx, barY, r * 2.1, tint + '70')
      poly(c, fill, gx - r * 1.08, barY, gx, barY - r * 0.9, gx + r * 0.34, barY, gx, barY + r * 0.9)
      line(
        c,
        tint,
        1.6 * z,
        gx - r * 1.08,
        barY,
        gx,
        barY - r * 0.9,
        gx + r * 0.34,
        barY,
        gx,
        barY + r * 0.9,
        gx - r * 1.08,
        barY
      )
      dot(c, gx, barY, 1.9 * z, '#f2ffff')
    }
  }
}
