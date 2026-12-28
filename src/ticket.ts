import { WING_VERSION, MAX_DUO } from './stitch.ts'
import qr from 'qrcode-generator'
import { dateKey, pair, type RecordData, type Score } from './archive.ts'
import { END, SCHEMA, type Tape } from './physics.ts'
import { validRecording } from './replay.ts'

// Plain text is deliberately the default. Even offline and at a loopback booth,
// a scanner can display all the fields without fetching a page.
export function receipt(r: Score) {
  return [
    'SKYLOOM  /  ' + dateKey(r.time),
    pair(r).replace('×', 'x'),
    'SOLO ' + r.solo + '  |  DUO ' + r.relay,
    r.rescued === undefined
      ? 'GATES ' + r.hits + '/9  |  KNOTS ' + r.knots + '/9'
      : 'STITCHES ' + r.hits + '/9  |  BUTTERFLIES ' + r.knots + '/9',
    'TOTAL ' + (r.solo + r.relay)
  ].join('\n')
}
export function modules(payload: string) {
  if (!/^[\x20-\x7e\n]+$/.test(payload)) throw Error('QR content must be ASCII')
  const code = qr(0, 'M')
  code.addData(payload, 'Byte')
  code.make()
  const size = code.getModuleCount()
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => code.isDark(row, col))
  )
}
export function drawCode(canvas: HTMLCanvasElement, payload: string) {
  const bits = modules(payload)
  const n = bits.length + 8
  const scale = Math.max(4, Math.ceil(640 / n))
  canvas.width = canvas.height = n * scale
  const c = canvas.getContext('2d', { alpha: false })!
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.fillStyle = '#071e38'
  bits.forEach((row, y) =>
    row.forEach((v, x) => {
      if (v) c.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale)
    })
  )
  canvas.dataset.format = payload.startsWith('SKYLOOM') ? 'score' : 'link'
}
// Share only the preceding controls, never import a stranger's result into the board.
// Delta coding handles ordinary gestures. A bounded bitmap covers pathological taps.
function packed(edges: number[]) {
  let previous = 0
  const data: number[] = []
  for (const edge of edges) {
    const d = edge - previous
    if (d >= 128) data.push(128 | (d >> 7))
    data.push(d & 127)
    previous = edge
  }
  if (data.length < END / 8) return [0, ...data]
  const bits = new Uint8Array(END / 8)
  for (const edge of edges) bits[edge >> 3] |= 1 << (edge & 7)
  return [1, ...bits]
}
function check(a: Uint8Array) {
  // Typo/truncation check only. Shared scores are untrusted.
  let x = 0,
    y = 0
  for (const v of a) {
    x = (x + v) % 255
    y = (y + x) % 255
  }
  return (x << 8) | y
}
export function challengeCode(r: RecordData) {
  const t = r.prior
  if (!validRecording(t)) throw Error('Missing prior')
  const payload = packed(t.edges)
  const bytes = new Uint8Array(50 + payload.length),
    v = new DataView(bytes.buffer)
  v.setUint8(0, SCHEMA)
  v.setUint8(1, t.version ?? 1)
  v.setUint32(2, t.seed)
  v.setUint32(6, r.partner)
  v.setUint32(10, r.id)
  v.setUint16(14, r.solo)
  v.setUint16(16, r.relay)
  v.setUint8(18, r.knots)
  v.setUint8(19, +r.demo)
  v.setUint16(20, r.priorKnots ?? 0)
  v.setFloat64(22, t.params.gravity)
  v.setFloat64(30, t.params.lift)
  v.setFloat64(38, t.params.flow)
  v.setUint16(46, END)
  bytes.set(payload, 48)
  v.setUint16(bytes.length - 2, check(bytes.subarray(0, -2)))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}
export function challengeURL(r: RecordData, url: string) {
  if (r.practice || (!r.solo && !r.relay)) return ''
  const base = new URL(url)
  if (
    !['https:', 'http:'].includes(base.protocol) ||
    /^(127\.|localhost\.?$|0\.0\.0\.0$)/i.test(base.hostname) ||
    base.hostname === '[::1]'
  )
    return ''
  base.search = ''
  base.hash = 'relay=' + challengeCode(r)
  return base.href.length < 1300 ? base.href : ''
}
export function decodeChallenge(s: string) {
  if (!/^[0-9a-zA-Z_-]{68,800}$/.test(s)) return
  try {
    const binary = atob(s.replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0)),
      v = new DataView(bytes.buffer)
    if (
      bytes.length < 51 ||
      bytes[0] !== SCHEMA ||
      v.getUint16(46) !== END ||
      v.getUint16(bytes.length - 2) !== check(bytes.subarray(0, -2))
    )
      return
    const edges: number[] = []
    const data = bytes.subarray(49, -2)
    if (bytes[48] === 1) {
      if (data.length !== END / 8) return
      for (let i = 0; i < END; i++) if (data[i >> 3] & (1 << (i & 7))) edges.push(i)
    } else if (bytes[48] === 0) {
      let edge = 0
      for (let i = 0; i < data.length; i++) {
        let d = data[i]
        if (d & 128) {
          if (++i === data.length || data[i] > 127) return
          d = ((d & 127) << 7) | data[i]
        }
        edge += d
        edges.push(edge)
      }
    } else return
    const prior: Tape = {
      seed: v.getUint32(2),
      version: bytes[1],
      params: { gravity: v.getFloat64(22), lift: v.getFloat64(30), flow: v.getFloat64(38) },
      edges
    }
    const partner = v.getUint32(6),
      pilot = v.getUint32(10),
      solo = v.getUint16(14),
      relay = v.getUint16(16),
      knots = bytes[18],
      priorKnots = v.getUint16(20)
    if (
      !validRecording(prior) ||
      !pilot ||
      priorKnots > 511 ||
      solo > 9000 ||
      relay > (prior.version === WING_VERSION ? MAX_DUO : 8400) ||
      knots > 9 ||
      bytes[19] > 1
    )
      return
    return { prior, partner, demo: !!bytes[19], priorKnots, pilot, solo, relay, knots }
  } catch {
    return
  }
}
