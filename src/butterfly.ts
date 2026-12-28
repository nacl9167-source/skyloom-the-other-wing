import { type Pen, dot, glow, gradient, line, mix, poly, star, TAU } from './art'
import { type Loom, type Stitch } from './stitch'

type Point = [number, number]
export type WingShape = { left: number[]; right: number[]; rescue: boolean; clutch: boolean }
const divisions = 48
export function shape(l: Loom, s: Stitch): WingShape {
  const a = l.prior[s.i]
  const sample = (j: Stitch, side: number) =>
    Array.from({ length: divisions + 1 }, (_, k) => {
      const t = j.start + Math.round(((j.tick - j.start) * k) / divisions)
      return k === 0 || k === divisions ? 0 : side < 0 ? l.ghost[t] : l.frames[t].y
    })
  const left = sample(a, -1),
    right = sample(s, 1)
  if (s.rescue) {
    // Reweave the missing sections with the new pilot's silk. A broken track
    // still influences the repaired contour, including a held-out edge.
    for (let k = 1; k < divisions; k++) {
      const u = k / divisions
      left[k] = 0.78 * right[k] + 0.22 * Math.max(left[k], Math.sin(Math.PI * u) * 0.63)
    }
  }
  return { left, right, rescue: s.rescue, clutch: s.clutch }
}
const ocean = ['#134385', '#2665af', '#138fc8', '#65caff', '#caefff', '#51e2fb', '#1279ba']
const honey = ['#9e461e', '#d57729', '#e6a033', '#ffcd68', '#fff7cb', '#ffed9d', '#e18b24']
const cuts = [0, 6, 13, 18, 20, 23, 28, 31, 34, 39, 42, 45, 48]
const colors = [1, 3, 5, 4, 2, 3, 1, 6, 3, 5, 2, 1]

// A narrow shadow meets a foil bevel at each raised fold. Specular light
// moves across the paper as the dihedral angle changes on a wing beat.
function ridge(c: Pen, base: Point, a: Point, tip: Point, b: Point, shine: number, cold: boolean) {
  const [x, y] = tip
  const lip = 0.1 + 0.12 * shine
  const tint = cold ? '#b6fcff' : '#fff4b4'
  const ink = gradient(c, base[0], base[1], x, y, tint + '00', tint + '96', '#fffef3', tint + '4d')
  poly(c, cold ? '#08184961' : '#77221453', ...base, mix(x, a[0], 0.16), mix(y, a[1], 0.16), x, y)
  poly(c, ink, ...base, x, y, mix(x, b[0], lip), mix(y, b[1], lip))
  const u = 0.36 + shine * 0.48
  const mid: Point = [x * u, mix(base[1], y, u)]
  const f = 0.05 * shine ** 2
  poly(c, '#fffde5ab', ...base, mid[0] + (b[0] - x) * f, mid[1] + (b[1] - y) * f, x, y)
}

// The gold stitches follow the repaired left contour, even on a replay
// with a different pull. The blue paper stays visible between the ties.
function sutures(c: Pen, pts: Point[], base: Point, w: number) {
  const seam: number[] = []
  for (const [k, u] of [
    [11, 0.94],
    [14, 0.64],
    [21, 0.49],
    [26, 0.61],
    [31, 0.96]
  ]) {
    const [x, y] = pts[k]
    seam.push(x * u, mix(base[1], y, u))
  }
  line(c, '#133368ba', 4.1 * w, ...seam)
  line(c, '#ffb738', 2.9 * w, ...seam)
  line(c, '#fff5b5', 1.25 * w, ...seam)
  for (let j = 2; j < seam.length; j += 2) {
    const x = (seam[j - 2] + seam[j]) / 2
    const y = (seam[j - 1] + seam[j + 1]) / 2
    const dx = seam[j] - seam[j - 2],
      dy = seam[j + 1] - seam[j - 1]
    const d = (5 * w) / Math.max(1, Math.hypot(dx, dy))
    line(c, '#ffd65e', 3.3 * w, x - d * dy, y + d * dx, x + d * dy, y - d * dx)
    line(c, '#fffcea', 1.4 * w, x - d * dy, y + d * dx, x + d * dy, y - d * dx)
  }
  star(c, seam[4], seam[5], w * 9, '#fff4ab')
}

// Lift each sampled strip about the shared 3D spine, with shallow pleats between
// mountain and valley folds. Perspective shortens the far wing on a banking turn.
export function butterfly(
  c: Pen,
  wings: WingShape,
  span: number,
  height: number,
  hinge: number,
  form = 1,
  bank = 0,
  print = false
) {
  const small = span < 95 && !print
  const weight = Math.max(0.6, Math.min(2.1, span / 120))
  c.save()
  c.lineJoin = 'round'
  for (const side of [-1, 1]) {
    const left = side < 0
    const samples = left ? wings.left : wings.right
    const palette = left ? ocean : honey
    const angle = hinge + side * bank
    const edge = left && !wings.rescue ? '#a9ffff' : '#fff0ac'
    const rim = wings.rescue ? '#ffba39' : left ? '#1f8dd8' : '#d4812a'
    const points: Point[] = samples.map((reach, k) => {
      const u = k / divisions
      const crest = Math.max(0, 1 - Math.abs(u - 0.417) * 3.2)
      const notch = Math.max(0, 1 - Math.abs(u - 0.646) * 6.4)
      const tail = Math.max(0, 1 - Math.abs(u - 0.875) * 9)
      const radius = span * reach * mix(1, 1.02 + 0.21 * crest - 0.39 * notch - 0.09 * u, form)
      const depth = radius * Math.sin(angle)
      const scale = 1 / (1 - depth / (span * 5.6))
      return [
        side * radius * Math.cos(angle) * scale,
        (height * (u - 0.5 + form * reach * (-0.47 * crest + 0.38 * tail + 0.24 * (u - 0.53))) -
          depth * 0.38) *
          scale
      ]
    })
    const base: Point = [0, 0.06 * height]
    const outline = points.flat()
    poly(c, palette[1], ...outline)
    for (let j = 0; j < cuts.length - 1; j++) {
      const from = cuts[j],
        to = cuts[j + 1],
        tip = points[to]
      const strip = outline.slice(2 * from, 2 * to + 2)
      const ink = small
        ? palette[colors[j]]
        : gradient(c, ...base, ...tip, palette[0], palette[colors[j]], palette[j % 2 === 0 ? 4 : 2])
      poly(c, ink, ...base, ...strip)
      const shoulder: Point = [tip[0] * 0.67, mix(base[1], tip[1], 0.67)]
      poly(c, j % 2 ? '#ffffff52' : '#230d5930', ...base, ...points[from], ...shoulder)
      if (!small) line(c, '#fffde682', weight * 0.51, ...base, ...tip)
    }
    if (!small) {
      for (let j = 2; j < cuts.length - 1; j += 2) {
        const shine = Math.cos(angle * 2.2 + j * 0.49 + side * 0.19) ** 2
        ridge(c, base, points[cuts[j - 1]], points[cuts[j]], points[cuts[j + 1]], shine, left)
      }
      if (left && wings.clutch) sutures(c, points, base, weight)
    }
    // Contrasting silk inlays just inside the cut edge.
    for (const [u, tint, w] of [
      [0.95, rim, 1.45],
      [0.9, edge, 0.6]
    ] as const)
      line(c, tint, w * weight, ...points.flatMap(([x, y]) => [x * u, mix(base[1], y, u)]))
    line(c, rim, weight * (wings.rescue ? 3.9 : 1.9), ...outline)
    line(c, edge, weight, ...outline)
    if (!small)
      for (const k of [20, 42]) {
        const [x, y] = points[k]
        const shine = Math.cos(angle * 2.8 + (k - 20) * 0.07) ** 4
        glow(c, x, y, (6 + 12 * shine) * weight, edge + 'b0')
        star(c, x, y, weight * (2.2 + 5.5 * shine), '#fffef2')
      }
    for (const k of [18, 38]) {
      const [x, y] = points[k]
      const xx = x * 0.77,
        yy = mix(base[1], y, 0.77)
      const r = Math.min(Math.abs(x) * 0.082, height * 0.07)
      poly(c, palette[0], xx - r, yy, xx, yy - 1.32 * r, xx + r, yy, xx, yy + 1.32 * r)
      star(c, xx, yy, r, edge)
    }
    if (wings.rescue) {
      for (const k of [12, 20, 28, 39, 42]) {
        const [x, y] = points[k]
        glow(c, x, y, weight * 10, '#ffb83fe0')
        star(c, x, y, weight * (k === 20 ? 9 : 5), '#fffbe4')
      }
    }
  }
  const b = Math.max(1.3, Math.min(span * 0.036, height * 0.052)) * form
  if (b > 0) {
    for (const s of [-1, 1]) {
      line(c, '#fff6ce', weight, 0, -height * 0.19, b * 1.25 * s, -height * 0.33, 4 * b * s, -height * 0.4)
      dot(c, 4 * b * s, -height * 0.4, weight * 1.3, '#fff8da')
    }
    poly(c, '#0e315f', -b, 0, 0, -height * 0.26, b, 0, 0, height * 0.4)
    poly(c, '#fff1ae', 0, -height * 0.26, b, 0, 0, height * 0.4)
    dot(c, 0, -height * 0.2, b * 0.84, '#fff3d1')
    star(c, 0, 0, 2.45 * b)
  }
  c.restore()
}
export function sparks(c: Pen, r: number, p: number, rescue = false) {
  const colors = rescue ? ['#fff8c8', '#ffc44f', '#fffefa'] : ['#a5f9ff', '#fff1ab', '#fcfbff']
  c.save()
  c.globalAlpha *= 1 - p
  for (let k = 0; k < 46; k++) {
    const a = (TAU * k) / 46 + p * 0.16,
      radius = r * (0.34 + 0.7 * p) * (1 + 0.22 * Math.sin(73 * k))
    const x = Math.cos(a) * radius,
      y = Math.sin(a) * radius * 0.72
    if (k % 3 === 0) star(c, x, y, 3 + 4 * (1 - p), colors[k % 2])
    else line(c, colors[k % 3], 1.2, x * 0.92, y * 0.92, x, y)
  }
  c.restore()
}
