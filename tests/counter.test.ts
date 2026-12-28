import { describe, expect, it } from 'vitest'
import {
  END,
  SEED,
  capture,
  demoPilot,
  makePilot,
  noWind,
  replay,
  trail,
  wake,
  type Frame,
  type Tape
} from '../src/physics'

const previous = {
  normal: demoPilot(SEED),
  edge: capture(f => f.tick < 78 || f.y + 0.42 * f.v > 0.146, noWind, SEED),
  turbulent: capture(f => Math.floor((f.tick + 36) / 169) % 2 === 0, noWind, SEED)
}
const total = (f: Frame) => f.solo + f.relay
const last = (frames: Frame[]) => frames[END]
const solo = capture(makePilot(false), noWind, SEED)
const soloPath = replay(solo, noWind)
const bytes = (frames: Frame[]) => Buffer.from(Float64Array.from(frames, f => f.y).buffer)
for (const [name, prior] of Object.entries(previous)) {
  const wind = wake(trail(prior))
  const play = (t: Tape) => replay(t, wind)
  const active = capture(makePilot(true), wind, SEED)
  const a = play(active),
    b = play(solo)
  const diff = a.reduce((v, f, i) => v + Math.abs(f.y - b[i].y), 0) / a.length
  const gain = total(last(a)) - total(last(b))
  describe(name, () => {
    it('pays for leaving the direct line and returning to the gates', () => {
      console.log(
        name,
        'solo/knots/total',
        last(b).solo,
        last(b).knots,
        total(last(b)),
        'chase',
        last(a).hits,
        last(a).solo,
        last(a).knots,
        total(last(a)),
        'gain',
        gain,
        'mean dy',
        diff.toFixed(4)
      )
      expect(diff).toBeGreaterThan(0.04)
      expect(last(a).hits).toBe(9)
      expect(last(a).knots - last(b).knots).toBeGreaterThanOrEqual(2)
      expect(gain).toBeGreaterThan(900)
    })
    it('preserves the entire solo line including all nine passes', () => {
      expect(bytes(b).equals(bytes(soloPath))).toBe(true)
      expect(last(b).hits).toBe(9)
      expect(last(b).solo).toBeGreaterThan(8100)
      expect(last(b).solo).toBe(last(soloPath).solo)
    })
    it.each([true, false])('rejects constant held=%s', held => {
      const f = last(play(capture(() => held, wind, SEED)))
      expect(total(f)).toBe(0)
    })
    it('replays all 4321 samples bit for bit, even after JSON storage', () => {
      const copy = play(JSON.parse(JSON.stringify(active)))
      expect(copy.length).toBe(END + 1)
      expect(bytes(a).equals(bytes(copy))).toBe(true)
      expect(copy).toEqual(a)
    })
  })
}
