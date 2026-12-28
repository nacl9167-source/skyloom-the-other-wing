export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Ink = CanvasGradient | string
export const TAU = 2 * Math.PI
export const sat = (n: number) => Math.max(0, Math.min(n, 1))
export const mix = (a: number, b: number, k: number) => a + (b - a) * k
export const ease = (t: number) => sat(t) ** 2 * (3 - 2 * sat(t))
export function random(i: number) {
  const n = Math.sin(i * 162.123 + 5.22) * 13579.363
  return n - Math.floor(n)
}
export function gradient(c: Pen, x: number, y: number, u: number, v: number, ...cols: string[]) {
  const g = c.createLinearGradient(x, y, u, v)
  cols.forEach((col, i) => g.addColorStop(i / (cols.length - 1), col))
  return g
}
export function glow(c: Pen, x: number, y: number, r: number, color: string, inner = 0) {
  const g = c.createRadialGradient(x, y, inner, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
export function path(c: Pen, pts: number[]) {
  c.beginPath()
  c.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1])
}
export function line(c: Pen, ink: Ink, w: number, ...pts: number[]) {
  path(c, pts)
  c.lineWidth = w
  c.strokeStyle = ink
  c.stroke()
}
export function poly(c: Pen, ink: Ink, ...pts: number[]) {
  path(c, pts)
  c.closePath()
  c.fillStyle = ink
  c.fill()
}
export function dot(c: Pen, x: number, y: number, r: number, ink: Ink) {
  c.beginPath()
  c.arc(x, y, r, 0, TAU)
  c.fillStyle = ink
  c.fill()
}
export function star(c: Pen, x: number, y: number, r: number, ink: Ink = '#ffffff') {
  const a = r * 0.13
  poly(
    c,
    ink,
    x - r * 0.75,
    y,
    x - a,
    y - a,
    x,
    y - r,
    x + a,
    y - a,
    x + r * 0.75,
    y,
    x + a,
    y + a,
    x,
    y + r,
    x - a,
    y + a
  )
}
export function ring(
  c: Pen,
  x: number,
  y: number,
  rx: number,
  ry: number,
  ink: Ink,
  w: number,
  a = 0,
  b = TAU
) {
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, a, b)
  c.strokeStyle = ink
  c.lineWidth = w
  c.stroke()
}
export function label(
  c: Pen,
  text: string,
  x: number,
  y: number,
  size: number,
  ink: Ink,
  align: CanvasTextAlign = 'center',
  bold = 600,
  tracking = 0
) {
  c.fillStyle = ink
  c.textAlign = align
  c.textBaseline = 'middle'
  c.font = bold + ' ' + size + 'px "Segoe UI", "Microsoft YaHei", sans-serif'
  c.letterSpacing = tracking + 'px'
  c.fillText(text, x, y)
  c.letterSpacing = '0px'
}
const prism = ['#7df9ff', '#88b5ff', '#ccaaff', '#ffaec8', '#ffe09f', '#94ffdf']

// Folded dart, seen from slightly above and behind the port wing.
export function dart(
  c: Pen,
  x: number,
  y: number,
  width: number,
  pitch: number,
  spread: number,
  t: number,
  bloom = -1,
  gold = false
) {
  c.save()
  c.translate(x, y)
  c.rotate(pitch)
  const s = width / 320
  c.scale(s, s)
  const tip = 181,
    rear = -139
  const back = -58 - 22 * spread + 2 * Math.sin(t * 3.8),
    front = 69 + 27 * spread + 3 * Math.cos(t * 3.8)
  c.lineJoin = 'round'
  glow(c, 15, 0, 160, '#cbfaff39')
  // Distant wing, keel and lower reflected light
  poly(c, gradient(c, 0, back, 0, 4, '#ffffff', '#e4f1fe', '#b5d1e9'), rear, back, tip, -12, -68, 14)
  poly(c, gradient(c, -45, 25, 30, -20, '#4190d2', '#94b8e1', '#f6faff'), rear, back, -68, 14, -31, -9)
  poly(c, '#4582bb', -68, 14, -31, -9, tip, -12, -39, 44)
  poly(c, gradient(c, -38, 46, -48, -8, '#effbff', '#95b6de', '#5186bf'), -38, 44, -31, -9, tip, -12)
  poly(c, '#1e508e', -31, -9, -20, 33, tip, -12)
  poly(c, gradient(c, -38, 46, -48, -8, '#bdd8ef', '#6aa4db', '#23518d'), -31, -9, -52, 36, tip, -12)
  // Porcelain upper wing, thin bevel and folded-out wingtip
  poly(c, gradient(c, -40, -12, -23, front, '#ffffff', '#f5faff', '#bfdbf4'), -31, -9, tip, -12, -105, front)
  poly(c, gradient(c, 0, 0, -10, front, '#ffffff', '#d7eafb'), -31, -9, tip, -12, -38, 23)
  poly(c, gradient(c, -110, front, -60, 2, '#f5fcff', '#a4c9ed'), -105, front, -38, 23, tip, -12)
  poly(c, '#87b0df', -105, front, -38, 23, -31, -9)
  poly(c, '#effaff', -105, front, -44, 21, -31, -9)
  poly(
    c,
    gradient(c, -110, front, -68, front * 0.53, '#0d4d92', '#509bd7'),
    -105,
    front,
    -75,
    front * 0.57,
    -47,
    front * 0.665
  )
  poly(c, '#bee4fa', -105, front, -75, front * 0.57, -82, front * 0.786)
  line(c, '#ffffff', 1.7, rear, back, tip, -12, -105, front)
  line(c, '#ffffffee', 1.3, -31, -9, tip, -12)
  line(c, '#ffffffac', 1, -31, -9, -105, front)
  poly(c, '#5499d6', rear, back, rear + 38, back + (-12 - back) * 0.117, -101, back * 0.59)
  poly(c, '#a5cdf1', rear, back, -101, back * 0.59, -92, back * 0.47)
  line(c, '#fff4d0', 2, -78, front * 0.55, -44, front * 0.65)
  star(c, -65, front * 0.763, 5.5)
  if (width > 100) {
    line(c, '#8dbde972', 0.86, -69, front * 0.48, 133, -9)
    line(c, '#ffffffbd', 1, rear, back, -33, -9)
    star(c, 171, -12, 6 + Math.sin(t * 2) * 2)
  }
  if (gold) {
    poly(c, gradient(c, rear, back, tip, -12, '#ffbb3f', '#fff4ba', '#ffe385'), rear, back, tip, -12, -31, -9)
    poly(c, '#ae5729', rear, back, -31, -9, -68, 14)
    poly(c, gradient(c, -75, front, 55, -14, '#d77d22', '#ffca51', '#fff5cf'), -105, front, -38, 23, tip, -12)
    poly(c, '#bf6028', -105, front, -75, front * 0.57, -47, front * 0.665)
    poly(c, '#fff7c6', -105, front, -31, -9, -38, 23)
    poly(c, '#9e5121', -31, -9, -39, 44, -56, 35)
    line(c, '#fffadc', 3, rear, back, tip, -12, -105, front)
    star(c, -65, front * 0.763, 8)
  }
  // A short sweep on the leading edges, then a much finer sheen while armed.
  if (bloom >= 0) {
    const shine = gradient(c, rear, 0, tip, -12, '#8affea', '#84e6ff', '#cebbff', '#ffbac8', '#fff1ad')
    c.save()
    c.lineJoin = 'round'
    c.lineCap = 'round'
    c.globalAlpha = 0.21 + 0.14 * bloom
    line(c, shine, 11 + 10 * bloom, rear, back, tip, -12, -105, front)
    c.globalAlpha = 0.88
    line(c, shine, 4.7 + 2.4 * bloom, rear, back, tip, -12, -105, front)
    for (const [u, v] of [
      [rear, back],
      [-105, front]
    ]) {
      glow(c, u, v, 32 + 15 * bloom, '#b6f9ffb8')
      star(c, u, v, 8 + 7 * bloom, '#ffffff')
      if (bloom > 0) {
        const p = 1 - Math.sqrt(bloom)
        star(c, mix(u, tip, p), mix(v, -12, p), 19 * Math.sin(Math.PI * p), '#ffffff')
      }
    }
    c.restore()
  }
  c.restore()
}

// The ring opening is exactly the distance used by the physics. Split the
// front and rear arcs so the body can fly through the rim.
export function gate(
  c: Pen,
  x: number,
  y: number,
  r: number,
  idx: number,
  t: number,
  front = false,
  lit = false,
  ornament = false,
  finale = true
) {
  c.save()
  c.translate(x, y)
  c.scale(r / 100, r / 100)
  if (finale && idx === 8 && !front && !ornament) {
    glow(c, 0, 0, 182, '#f0b1ff48')
    for (const scale of [1, 1.11])
      for (let j = 0; j < 12; j++) {
        const a = (j * TAU) / 12
        ring(
          c,
          0,
          0,
          82 * scale,
          136 * scale,
          j % 2 ? '#ffda85' : '#ffe8c9',
          j % 2 ? 2 : 4,
          a + 0.025,
          a + TAU / 12 - 0.025
        )
        const x = Math.cos(a) * 82 * scale,
          y = Math.sin(a) * 136 * scale
        star(c, x, y, j % 2 ? 4 : 8, prism[j % 6])
      }
    for (const s of [-1, 1])
      for (let j = 0; j < 4; j++) {
        const x = -56 - j * 10,
          y = (40 + j * 17) * s
        poly(c, j % 2 ? '#ffda96' : '#fff6cc', x, y, x - 66 + j * 7, y + s * 23, x + 12, y + s * 11)
      }
  }
  const ink = gradient(c, 0, -110, 0, 110, '#ffffff', '#adcdf2', '#4f86ba', '#e4f5ff', '#fdfdff')
  const gold = gradient(c, 0, -120, 0, 120, '#fffada', '#ffdf98', '#daaa64', '#fff1b6')
  const a = front ? -Math.PI / 2 : Math.PI / 2,
    b = a + Math.PI
  if (!front) {
    const g = c.createRadialGradient(0, 0, 14, 0, 0, 95)
    g.addColorStop(0, '#94e7ff0a')
    g.addColorStop(1, lit ? '#9cffff9e' : '#a9ddff4a')
    c.save()
    c.scale(0.54, 1.1)
    dot(c, 0, 0, 96, g)
    c.restore()
    ring(c, 0, 0, 65, 117, '#ecfdff91', 1.2)
    for (let j = 0; j < 36; j++) {
      const a = (j * TAU) / 36
      const d = j % 3 === 0 ? 7 : 3
      line(
        c,
        '#f7fdffb8',
        1,
        Math.cos(a) * 67,
        Math.sin(a) * 119,
        Math.cos(a) * (67 + d),
        Math.sin(a) * (119 + d)
      )
    }
    for (const s of [-1, 1]) {
      const u = 6 + s * Math.sin(t * 1.3) * 3
      poly(c, '#dff5ffeb', -50, s * 54, -100, s * (59 + u), -65, s * 39)
      poly(c, '#829fd5', -50, s * 54, -100, s * (59 + u), -60, s * 50)
      poly(c, '#fff1ca', -65, s * 35, -85, s * (40 + u), -64, s * 26)
    }
  }
  ring(c, -3, 0, 53, 104, '#25548bac', 9, a, b)
  ring(c, 0, 0, 54, 104, ink, 8, a, b)
  ring(c, 2, 0, 55, 104, '#ffffff', 1.8, a, b)
  ring(c, 0, 0, 47, 99, lit ? '#fff1af' : '#96f4ff', 2.7, a, b)
  ring(c, 0, 0, 61, 112, gold, 1.4, a, b)
  for (let j = 0; j < 6; j++) {
    const h = a + ((j + 0.5) * Math.PI) / 6
    ring(c, 0, 0, 52, 104, '#ffffff', 2.4, h - 0.11, h + 0.11)
  }
  if (front) {
    for (const s of [-1, 1]) {
      poly(c, ink, 0, s * 83, -13, s * 107, 0, s * 134, 13, s * 107)
      poly(c, gold, 0, s * 91, -8, s * 107, 0, s * 124, 8, s * 107)
      poly(c, '#4787bd', 0, s * 96, 0, s * 119, 5, s * 107)
      star(c, 0, s * 107, 7)
    }
    if (!ornament) {
      c.shadowColor = '#193e7a'
      c.shadowBlur = 5
      label(
        c,
        finale && idx === 8 ? '09  ×2' : String(idx + 1).padStart(2, '0'),
        0,
        finale && idx === 8 ? -174 : -150,
        18,
        finale && idx === 8 ? '#fff1bc' : '#ffffff',
        'center',
        650,
        3
      )
      c.shadowBlur = 0
    }
    const p = t * 0.72 + idx
    star(c, Math.cos(p) * 61, Math.sin(p) * 112, 8)
  }
  c.restore()
}
