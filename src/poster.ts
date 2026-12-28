import { type Pen, dot, glow, gradient, label, line, random, ring, star, TAU } from './art'
import { sky, software } from './sky'
import { dateKey, pair, score, type RecordData } from './archive'
import { type Loom, rescueList } from './stitch'
import { butterfly, shape } from './butterfly'

export function poster(c: Pen, record: RecordData, flight: Loom, t: number, zh: boolean, portrait: boolean) {
  const w = portrait ? 760 : 1200,
    h = portrait ? 1000 : 760
  const { stitches, patterns } = flight
  const pad = 60
  c.save()
  c.scale(c.canvas.width / w, c.canvas.height / h)
  sky(c, w, h, t * 0.25, 8, true)
  c.fillStyle = gradient(c, 0, 0, 0, h, '#06173318', '#0828536e', '#0a3267bd', '#08204ba3', '#051430ba')
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 210; i++) {
    const x = 34 + random(i + 214) * (w - 68),
      y = h * (0.16 + random(i + 88) * 0.58)
    if (i % 12 === 0) star(c, x, y, 2.6 + Math.sin(t + i) * 2, '#ffecc0')
    else dot(c, x, y, 0.3 + random(i + 532) * 1.2, '#d7f5ff91')
  }
  const columns = portrait ? 3 : 9
  const cell = (w - 2 * pad) / columns
  const Y = (i: number) =>
    portrait ? 256 + Math.floor(i / 3) * 181 + (i % 3 === 1 ? 20 : 0) : 341 + Math.cos(i * Math.PI) * 68
  const X = (i: number) => pad + cell * ((i % columns) + 0.5)
  // Laid warp and weft. The two sets of threads carry the recorded excursions
  // under each individual pair of folded wings, even on zero-point flights.
  for (const s of stitches) {
    const i = s.i,
      x = X(i),
      y = Y(i)
    const g = patterns[i]
    for (const side of [-1, 1]) {
      c.save()
      for (let k = 0; k < 22; k++) {
        const pts: number[] = []
        const v = k / 21
        for (let j = 0; j <= 48; j++) {
          const u = j / 48
          const tick = g.start + Math.round((g.end - g.start) * u)
          const u0 = (u - 0.5) * Math.PI
          const baseY = portrait
            ? y - (i % 3 === 1 ? 20 : 0) + Math.cos(u0) ** 2 * (i % 3 === 1 ? 20 : 0)
            : 341 + Math.cos(i * Math.PI + u0) * 68
          const d = side < 0 ? flight.ghost[tick] : flight.frames[tick].y
          const thread = Math.sin(u0 * 2 + v * 1.8 + t * 0.35) * Math.cos(u0)
          const offset =
            side * (6 + v * 15 + Math.cos(u0) * d * (54 + 29 * thread)) * (0.5 + Math.abs(0.5 - u) * 1.1)
          pts.push(x + (u - 0.5) * cell, baseY + offset + 22 * thread * v)
        }
        c.globalAlpha = k === 21 ? 0.98 : 0.36 + random(k + 65) * 0.35
        line(
          c,
          side < 0 ? ['#399fed', '#60edff', '#a5ccff'][k % 3] : ['#ffcd6e', '#ff9751', '#fff6a4'][k % 3],
          k === 21 ? 1.9 : 0.94,
          ...pts
        )
      }
      c.restore()
    }
    if (!portrait) line(c, '#abe9ff42', 1, x, y + 73, x, 510)
  }
  for (const s of stitches) {
    const i = s.i,
      x = X(i),
      y = Y(i),
      r = portrait ? 74 : 79
    const gold = s.rescue ? '#ffdb76' : '#fff4cf'
    const textY = portrait ? y + 79 : 529
    label(
      c,
      (s.rescue ? '✦  ' : s.perfect ? '◎  ' : '') + '0' + (i + 1),
      x,
      textY,
      portrait ? 18 : 16,
      s.closed && s.caught ? gold : '#9fb9d3',
      'center',
      650,
      2
    )
    if (s.relay) {
      c.save()
      c.translate(x, y)
      // A foil medallion sits behind the paper. Keep the thin outer arc
      // inside each cell so the numbers remain legible on the 3×3 print.
      glow(c, 0, 4, r * 1.14, '#051636e8', r * 0.36)
      if (s.perfect || s.clutch) {
        const radius = r * (portrait ? 0.83 : 0.91)
        const foil = gradient(c, -r, -r, r, r, '#efb15b', '#fffac8', '#e0a449', '#fff3cf')
        ring(c, 0, 0, radius, radius, foil, s.clutch ? 2.4 : 1.2)
        for (let j = 0; j < 12; j++) {
          const a = (TAU * j) / 12
          ring(c, 0, 0, radius + 3, radius + 3, '#ffdf9598', 0.75, a + 0.032, a + 0.45)
          if (j % 3 === 0) star(c, radius * Math.cos(a), radius * Math.sin(a), j === 9 ? 8 : 4, '#fff2ab')
        }
        if (s.clutch) {
          for (const side of [-1, 1]) star(c, side * 14, -radius + 1, 4.3, '#ffd470')
        }
      }
      c.rotate(0.18 * Math.sin(i * 3.6 + 1))
      glow(c, 0, 0, r * 1.6, s.rescue ? '#ffca666e' : '#88f3ff45')
      butterfly(c, shape(flight, s), r, r * 1.17, 0.24 + 0.14 * Math.sin(t * 1.3 + i), 1, 0, true)
      c.restore()
      if (!portrait) star(c, x, textY - 22, 6, gold)
    } else if (s.solo) {
      glow(c, x, y, 38, '#ffdf678a')
      ring(c, x, y, 17, 17, '#fff3bf', 1.6)
      star(c, x, y, 13, '#ffe591')
    } else {
      ring(c, x, y, 12, 12, '#8de9ff', 1.8, 0.58, 5.2)
      dot(c, x, y, 2, '#91deff')
    }
  }
  const recovered = rescueList(record.rescued)
  const clutch = rescueList(record.clutch)
  const perfect = stitches.filter(s => s.perfect).length
  const broken = rescueList(stitches.reduce((m, s) => (s.caught ? m : m | (1 << s.i)), 0))
  const caption = broken
    ? (zh ? '留给下一棒的孤星   ' : 'STRAY STARS   ') + broken
    : (zh ? '最长连击   ' : 'BEST STREAK   ') + record.best
  label(
    c,
    clutch
      ? (zh ? '✦ 惊险补翼   ' : '✦ CLUTCH RESCUE   ') + clutch
      : recovered
        ? (zh ? '✦ 补翼救场   ' : '✦ RESCUED   ') + recovered
        : perfect
          ? (zh ? '◎ 完美对称共振   ' : '◎ PERFECT SYMMETRY   ') + perfect + ' / 9'
          : caption,
    w / 2,
    h - 177,
    portrait ? 21 : 22,
    recovered ? '#fff0ac' : '#e0f7ff',
    'center',
    500,
    1
  )
  c.strokeStyle = '#c6eaff6b'
  c.lineWidth = 1
  c.strokeRect(24, 24, w - 48, h - 48)
  for (const u of [24, w - 24])
    for (const v of [24, h - 24]) {
      const dx = u < w / 2 ? 1 : -1,
        dy = v < h / 2 ? 1 : -1
      line(c, '#ffdf9bae', 1.35, u, v + dy * 37, u + dx * 10, v + dy * 10, u + dx * 37, v)
      star(c, u, v, 7, '#ffeeb5')
    }
  label(c, 'S K Y L O O M', pad, 70, 21, '#ffefcb', 'left', 650, 2.2)
  label(c, dateKey(record.time).replaceAll('-', '  /  '), w - pad, 70, 16, '#c0dfff', 'right', 600, 2)
  label(
    c,
    zh ? '天空织物海报' : 'Sky Loom Poster',
    pad,
    124,
    portrait ? 45 : 49,
    '#f6fbff',
    'left',
    350,
    -0.9
  )
  label(c, pair(record, zh ? '示范' : 'DEMO'), w - pad, 130, portrait ? 19 : 23, '#eefaff', 'right', 650, 2)
  const row = h - 134
  line(c, '#d5eaff68', 1, pad, row, w - pad, row)
  const fields = [
    [zh ? '个人金星' : 'SOLO STARS', score(record.solo), '#fff0cc'],
    [zh ? '双人接力' : 'DUO RELAY', score(record.relay), '#a7efff'],
    [zh ? '收针' : 'STITCHES', record.hits + ' / 9', '#f3faff'],
    [zh ? '双人纸蝶' : 'WINGS', record.knots + ' / 9', '#f3faff']
  ]
  fields.forEach(([name, value, color], i) => {
    const x = pad + (w - pad * 2) * [0, 0.31, 0.61, 0.852][i]
    label(
      c,
      name,
      x,
      row + 29,
      zh ? (portrait ? 18 : 17) : portrait ? 14 : 15,
      color,
      'left',
      600,
      portrait ? 1 : 2
    )
    label(c, value, x, row + 69, portrait ? 34 : 38, '#ffffff', 'left', 450)
  })
  c.restore()
}

export function exportPoster(record: RecordData, flight: Loom, zh: boolean, portrait: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = portrait ? 2280 : 3600
  canvas.height = portrait ? 3000 : 2280
  // Export is a full-frame readback. Bypass the emulated GPU copy on software renderers.
  const context = canvas.getContext('2d', software ? { willReadFrequently: true } : undefined)!
  poster(context, record, flight, 0, zh, portrait)
  return new Promise<boolean>(done =>
    canvas.toBlob(blob => {
      if (!blob) {
        done(false)
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'SKYLOOM-' + dateKey(record.time) + '-' + record.partner + 'x' + record.id + '.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      done(true)
    }, 'image/png')
  )
}
