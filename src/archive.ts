import { WING_VERSION, fixedCadence, loom } from './stitch.ts'
import { SEED, SCHEMA, demoPilot, type Session, type Frame } from './physics.ts'
import { validRecording, validTape, legacy, rawPath, playback, knotFlags } from './replay.ts'
export { validTape, rawPath }

export type Score = {
  id: number
  time: number
  partner: number
  demo: boolean
  solo: number
  relay: number
  hits: number
  knots: number
  best: number
  rescued?: number
  perfect?: number
  clutch?: number
  practice?: boolean
}
export type Track = 'solo' | 'relay'
export type RecordData = Session & Score & { mask: number }
export type Archive = { schema: number; serial: number; day: string; scores: Score[]; runs: RecordData[] }
// A different clock and scoring ceiling need a separate board. Leave the
// original course's recordings intact for its own player and inspector.
export const SLOT = 'skyloom.wings.v2'
export const LIMIT = 32
export const dateKey = (now = Date.now()) => {
  const d = new Date(now)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-')
}
export const pilotNumber = (id: number) => '#' + String(id).padStart(3, '0')
const fmt = new Intl.NumberFormat('en-US')
export const score = (n: number) => fmt.format(n)
export const pair = (r: Pick<Score, 'id' | 'partner' | 'demo'>, demo = 'DEMO') =>
  (r.demo ? demo : pilotNumber(r.partner)) + ' × ' + pilotNumber(r.id)
export const blank = (): Archive => ({ schema: SCHEMA, serial: 0, runs: [], scores: [], day: dateKey() })
// A flight always leaves wind. A score needs to qualify separately on each board.
const qualifies = (r: Score) => !r.practice && (r.solo > 0 || r.relay > 0)
export function ranked(book: Archive, by: Track, now = Date.now()) {
  if (dateKey(now) !== book.day) return []
  return book.scores.filter(r => !r.practice && r[by] > 0).sort((a, b) => b[by] - a[by] || a.id - b.id)
}
export function currentBoard(book: Archive, now = Date.now(), by: Track = 'solo') {
  return ranked(book, by, now).slice(0, 10)
}
export function standing(book: Archive, r: Score, by: Track, now = Date.now()) {
  if (r.practice || r[by] <= 0) return { rank: 0, gap: 0 }
  const list = ranked(book, by, now)
  const index = list.findIndex(value => value.id === r.id)
  return { rank: index + 1, gap: index > 0 ? list[index - 1][by] - r[by] : 0 }
}
export function handoff(book: Archive, demo = demoPilot) {
  const previous = book.runs[0]
  if (!previous) return { prior: demo(SEED), demo: true, partner: 0, priorKnots: 0 }
  return { prior: previous.input, demo: false, partner: previous.id, priorKnots: previous.mask }
}
export function saveFlight(book: Archive, session: Session, f: Frame, time = Date.now(), mask?: number) {
  const { solo, relay, knots, hits, best } = f
  const partner = session.partner ?? (session.demo ? 0 : book.serial)
  const result: Score = {
    id: ++book.serial,
    time,
    partner,
    demo: session.demo,
    solo,
    relay,
    knots,
    hits,
    best,
    ...('rescued' in f ? { rescued: Number(f.rescued) } : {}),
    ...('perfect' in f ? { perfect: Number(f.perfect) } : {}),
    ...('clutch' in f ? { clutch: Number(f.clutch) } : {}),
    ...(fixedCadence(session.input) ? { practice: true } : {})
  }
  const run: RecordData = {
    ...session,
    ...result,
    mask: mask ?? ('joined' in f ? Number(f.joined) : knotFlags(playback(session).frames))
  }
  book.runs.unshift(run)
  book.runs.length = Math.min(LIMIT, book.runs.length)
  if (book.day !== dateKey(time)) {
    book.day = dateKey(time)
    book.scores = []
  }
  if (qualifies(result)) book.scores.push(result)
  return run
}
export function resetDay(book: Archive, now = Date.now()) {
  book.day = dateKey(now)
  book.scores = []
}
export function restore(raw: string | null): Archive {
  try {
    const b: Archive = JSON.parse(raw ?? 'null')
    const validScore = (r: Score) =>
      [r.id, r.time, r.solo, r.relay, r.hits, r.knots].every(n => Number.isSafeInteger(n) && n >= 0) &&
      r.id <= b.serial &&
      r.hits <= 9 &&
      r.knots <= r.hits
    if (
      !b ||
      !Number.isSafeInteger(b.serial) ||
      b.serial < 0 ||
      !Array.isArray(b.runs) ||
      b.runs.length > LIMIT
    )
      return blank()
    if (b.schema != null && b.schema !== SCHEMA && b.schema !== 1) return blank()
    // A wing tape cannot be spliced onto a legacy vertical flight.
    const records = b.runs.filter(
      r =>
        validScore(r) &&
        validRecording(r.input) &&
        validRecording(r.prior) &&
        (r.input.version === WING_VERSION) === (r.prior.version === WING_VERSION)
    )
    const runs = records.map(r => {
      if (typeof r.demo !== 'boolean') r.demo = r.id === 1
      if (!Number.isSafeInteger(r.partner)) r.partner = r.demo ? 0 : r.id - 1
      if (!Number.isSafeInteger(r.best)) r.best = 0
      if (!Number.isInteger(r.mask) || r.mask < 0 || r.mask > 511) {
        if (r.input.version === WING_VERSION) r.mask = loom(r).frames.at(-1)!.joined
        else {
          const flight = playback(r)
          r.mask = knotFlags(flight.frames, flight.gates)
        }
      }
      return r
    })
    for (const r of runs)
      if (!Number.isInteger(r.priorKnots)) r.priorKnots = runs.find(p => p.id === r.partner)?.mask ?? 0
    // Old results are still watchable but never compete against the new course.
    if (b.schema !== SCHEMA) return { ...blank(), serial: b.serial, runs: runs.filter(r => legacy(r.input)) }
    if (!Array.isArray(b.scores) || typeof b.day !== 'string') return blank()
    return {
      schema: SCHEMA,
      serial: b.serial,
      day: b.day,
      runs,
      scores: b.scores.filter(
        r => validScore(r) && qualifies(r) && Number.isSafeInteger(r.partner) && typeof r.demo === 'boolean'
      )
    }
  } catch {
    return blank()
  }
}
export function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
export function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
export function toggleAt(edges: number[], tick: number) {
  if (edges.at(-1) === tick) edges.pop()
  else edges.push(tick)
}
