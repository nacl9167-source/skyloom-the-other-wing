// Bake sky sprites locally. No network, external art, GPU or native image codecs.
import { deflateSync, crc32 } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
const out = new URL('../src/sky/', import.meta.url)
mkdirSync(out, { recursive: true })
function u32(value) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(value)
  return b
}
function chunk(type, bytes) {
  const data = Buffer.concat([Buffer.from(type), bytes])
  return Buffer.concat([u32(bytes.length), data, u32(crc32(data))])
}
function png(name, w, h, pixels) {
  const header = Buffer.concat([u32(w), u32(h), Buffer.from([8, 6, 0, 0, 0])])
  const rows = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    const start = y * (4 * w + 1)
    rows[start] = 1
    for (let j = 0; j < 4 * w; j++) {
      const i = y * 4 * w + j
      rows[start + j + 1] = pixels[i] - (j < 4 ? 0 : pixels[i - 4])
    }
  }
  writeFileSync(
    new URL(name + '.png', out),
    Buffer.concat([
      Buffer.from('89504E470D0A1A0A', 'hex'),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows)),
      chunk('IEND', Buffer.alloc(0))
    ])
  )
}

let seed = 9
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
const table = Float32Array.from({ length: 128 ** 3 }, () => random() - 0.5)
const mix = (a, b, t) => a + t * (b - a)
const sat = a => Math.min(1, Math.max(0, a))
function noise(x, y, z) {
  let i = x | 0,
    j = y | 0,
    k = z | 0
  x -= i
  y -= j
  z -= k
  x *= x * (3 - 2 * x)
  y *= y * (3 - 2 * y)
  z *= z * (3 - 2 * z)
  const a = i & 127,
    b = (i + 1) & 127,
    c = (j & 127) * 128,
    d = ((j + 1) & 127) * 128,
    e = (k & 127) * 16384,
    f = ((k + 1) & 127) * 16384
  return mix(
    mix(mix(table[e + c + a], table[e + c + b], x), mix(table[e + d + a], table[e + d + b], x), y),
    mix(mix(table[f + c + a], table[f + c + b], x), mix(table[f + d + a], table[f + d + b], x), y),
    z
  )
}

// Overlapping billows displace a 3D density field. Integrate sunlight from the
// previous scanline, then integrate transmittance toward the viewer front to back.
function cloud(id, w, h, puffs) {
  seed = id * 4538
  const depth = Math.round(w * 0.18)
  const dz = 2.35
  const pixels = new Uint8ClampedArray(w * h * 4)
  let prev = new Float32Array(w * depth),
    next = prev.slice()
  const balls = []
  for (const [x, y, r] of puffs) {
    balls.push([x, y, 0, r])
    for (let i = 0; i < 10; i++) {
      const angle = random() * Math.PI * 2,
        d = r * (0.52 + random() * 0.42)
      balls.push([
        x + Math.cos(angle) * d,
        y + Math.sin(angle) * d,
        (random() - 0.5) * r,
        r * (0.22 + random() * 0.42)
      ])
    }
  }
  const row = new Float32Array(w * depth)
  for (let y = 0; y < h; y++) {
    row.fill(-1)
    for (const [cx, cy, cz, r] of balls) {
      const inv = 1 / (r * r)
      const t = 1 - (y - cy) ** 2 * inv
      if (t < -0.85) continue
      const z0 = depth / 2 + cz / dz
      for (let x = Math.max(0, Math.floor(cx - 1.37 * r)); x < Math.min(w, cx + 1.37 * r); x++) {
        const u = t - (x - cx) ** 2 * inv
        for (
          let z = Math.max(0, Math.floor(z0 - (1.37 * r) / dz));
          z < Math.min(depth, z0 + (1.37 * r) / dz);
          z++
        ) {
          const k = x * depth + z
          row[k] = Math.max(row[k], u - ((z - z0) * dz) ** 2 * inv)
        }
      }
    }
    for (let x = 0; x < w; x++) {
      let tr = 1,
        bright = 0
      for (let z = 0; z < depth; z++) {
        const k = x * depth + z
        let d = row[k]
        const shade =
          x >= w - 1 || z >= depth - 1
            ? 0
            : mix(mix(prev[k], prev[k + depth], 0.78), mix(prev[k + 1], prev[k + depth + 1], 0.78), 0.39)
        if (d > -0.85) {
          const zz = z * dz
          d +=
            0.95 * noise(x / 76, y / 76, zz / 76) +
            0.61 * noise(x / 31, y / 31, zz / 31) +
            0.33 * noise(x / 13, y / 13, zz / 13) +
            0.2 * noise(x / 5.7, y / 5.7, zz / 5.7) +
            0.12 * noise(x / 2.5, y / 2.5, zz / 2.5)
          d = sat(d * 2.2) * sat(y / 36) * sat(x / 60) * sat((w - x) / 60) * sat((h - y) / (h * 0.2))
        } else d = 0
        next[k] = shade * 0.996 + d
        if (d > 0 && tr > 0.001) {
          const a = tr * d * 0.143
          bright +=
            a *
            (0.46 * Math.exp(-shade * 0.069) +
              0.4 * Math.exp(-shade * 0.014) +
              0.14 * Math.exp(-shade * 0.004))
          tr -= a
        }
      }
      const alpha = (1 - tr) * sat(y / 25) * sat(x / 48) * sat((w - x) / 48) * sat((h - y) / (h * 0.21))
      if (alpha > 0.002) {
        const lit = sat(
          (bright / (1 - tr)) * 1.15 + 0.1 * noise(x / 66, y / 52, 1) + 0.055 * noise(x / 24, y / 18, 2)
        )
        const i = (y * w + x) * 4,
          sky = sat(1 - y / h)
        pixels[i] = mix(11 + 48 * sky, 255, lit)
        pixels[i + 1] = mix(53 + 89 * sky, 253, lit)
        pixels[i + 2] = mix(134 + 75 * sky, 249, lit) + Math.sin(lit * Math.PI) * 16
        pixels[i + 3] = alpha * 255
      }
    }
    ;[prev, next] = [next, prev]
  }
  png('bank' + id, w, h, pixels)
}
const banks = [
  [
    0,
    1120,
    670,
    [
      [149, 480, 88],
      [293, 410, 131],
      [442, 389, 145],
      [610, 255, 171],
      [772, 327, 131],
      [900, 405, 98],
      [664, 469, 144],
      [405, 533, 138],
      [840, 490, 89],
      [254, 500, 92]
    ]
  ],
  [
    1,
    1180,
    620,
    [
      [157, 388, 85],
      [298, 310, 113],
      [418, 222, 142],
      [551, 310, 132],
      [681, 363, 119],
      [841, 355, 112],
      [999, 417, 71],
      [363, 414, 131],
      [556, 448, 150],
      [760, 459, 90]
    ]
  ],
  [
    2,
    1280,
    500,
    [
      [197, 311, 76],
      [344, 265, 87],
      [430, 280, 115],
      [585, 207, 106],
      [722, 230, 101],
      [825, 271, 93],
      [990, 263, 88],
      [1105, 313, 61],
      [385, 337, 68],
      [636, 331, 96],
      [893, 340, 86]
    ]
  ],
  [
    3,
    1080,
    630,
    [
      [135, 441, 62],
      [265, 416, 101],
      [448, 317, 131],
      [567, 368, 135],
      [716, 217, 132],
      [815, 301, 104],
      [919, 402, 52],
      [640, 463, 128],
      [779, 452, 112],
      [385, 454, 108]
    ]
  ]
]
for (const bank of banks) {
  if (process.argv[2] && bank[0] !== Number(process.argv[2])) continue
  console.time('bake')
  cloud(...bank)
  console.timeEnd('bake')
}
