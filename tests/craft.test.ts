import { describe, expect, it } from 'vitest'
import { accompaniment } from '../src/sound'
import { HZ } from '../src/physics'
import { HITSTOP, demoWing, loom, pilot, tape } from '../src/stitch'
import { butterfly, shape } from '../src/butterfly'
import type { Pen } from '../src/art'
import { flightPath, foldLight, streamers, wake } from '../src/wing-light'

const demo = demoWing()
const mirror = loom({ input: demo, prior: demo, demo: true })
const wide = loom({ input: pilot(0.18), prior: demo, demo: true })
const pair = mirror.stitches.find(s => s.perfect)!
const join = wide.stitches.find(s => s.relay && !s.perfect)!
const prior = tape([...demo.edges.slice(0, 4), 962, 1340, ...demo.edges.slice(6)])
const repaired = loom({ input: pilot(0.18), prior, demo: false })
const rescue = repaired.stitches.find(s => s.clutch)!

function drawing() {
  const calls: [string, ...number[]][] = []
  const gradient = { addColorStop() {} }
  const c = new Proxy<Record<string, unknown>>(
    { globalAlpha: 1 },
    {
      get(obj, prop: string) {
        if (prop in obj) return obj[prop]
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient
        return (...coords: number[]) => {
          if (!coords.every(Number.isFinite)) throw Error('Invalid canvas coordinates for ' + prop)
          calls.push([prop, ...coords])
        }
      }
    }
  ) as unknown as Pen
  return { c, calls }
}

describe('Paper and starlight', () => {
  it('preserves the six-tick hold and the three distinct ring silhouettes after the hold', () => {
    expect(HITSTOP / HZ).toBe(0.05)
    const rings = [join, pair, rescue].map(s => {
      const { c, calls } = drawing()
      foldLight(c, s, 440, 260, 0.3, 1)
      return calls.filter(([name]) => name === 'ellipse')
    })
    expect(rings[0]).toHaveLength(2)
    expect(rings[1].length).toBeGreaterThan(rings[2].length)
    expect(rings[2].length).toBeGreaterThan(rings[0].length)
    const { c, calls } = drawing()
    foldLight(c, pair, 270, 200, 0.65, 1)
    streamers(c, 390, 844, 21, 0)
    expect(calls).toEqual([])
  })
  it('keeps the original samples immutable while etching the repaired paper', () => {
    const paper = shape(repaired, rescue)
    expect(paper.clutch).toBe(true)
    expect(paper.left).toHaveLength(49)
    const before = structuredClone(paper)
    const draw = (clutch: boolean) => {
      const { c, calls } = drawing()
      butterfly(c, { ...paper, clutch }, 79, 92, 0.25, 1, 0, true)
      return calls
    }
    expect(draw(true).length).toBeGreaterThan(draw(false).length)
    expect(draw(true)).toEqual(draw(true))
    expect(paper).toEqual(before)
  })
  it.each([
    [320, 640],
    [390, 844],
    [1280, 720],
    [1440, 900]
  ])('fans out and crosses inside the gate at %i × %i', (w, h) => {
    const size = Math.min(w * 0.18, h * 0.165)
    for (let count = 1; count <= 9; count++) {
      const paths = Array.from({ length: count }, (_, i) => flightPath(w, h, size, i, count))
      for (const [i, { path, start }] of paths.entries()) {
        expect(start + 0.354).toBeLessThan(1)
        const end = path(1)
        expect(
          Math.hypot((end.x - w * 0.5) / (size * 0.47), (end.y - h * 0.356) / (size * 0.99))
        ).toBeLessThan(1)
        if (i) expect(path(0).x - paths[i - 1].path(0).x).toBeGreaterThan(w * 0.1)
        const { c, calls } = drawing()
        wake(c, path, 0.47, 1.5, i)
        expect(calls.filter(([op]) => op === 'stroke')).toHaveLength(2)
        expect(calls.filter(([op]) => op === 'save').length).toEqual(
          calls.filter(([op]) => op === 'restore').length
        )
      }
    }
  })
})

describe('Tick-driven accompaniment', () => {
  it('enters in the same three chapters as the HUD, then releases at the ninth fold', () => {
    const voices = (i: number) => accompaniment(1, i, 0).map(t => t.voice)
    expect(voices(1)).toEqual(['pluck', 'chime'])
    expect(voices(2)).toEqual(['pluck', 'chime', 'pulse'])
    expect(voices(6).filter(v => v === 'chord')).toHaveLength(3)
    expect(voices(9)).toHaveLength(0)
    expect(accompaniment(1, 6, 0)[0].hz / accompaniment(1, 5, 0)[0].hz).toBeCloseTo(1.5)
    expect(accompaniment(1, 4, 6)[0].gain).toBeGreaterThan(accompaniment(1, 4, 0)[0].gain)
    expect(accompaniment(1, 4, 9)).toEqual(accompaniment(1, 4, 6))
  })
  it('places every attack on an eighth note at 120 BPM with bounded ranges and finite tails', () => {
    let count = 0
    for (let tick = 1; tick <= HZ * 36; tick++) {
      const tones = accompaniment(tick, 7, 5)
      if (tones.length === 0) continue
      expect((tick - 1) % (HZ / 4)).toBe(0)
      expect(tones.length).toBeLessThanOrEqual(6)
      for (const tone of tones) {
        expect(tone.attack).toBeGreaterThan(0)
        expect(tone.attack).toBeLessThan(tone.length)
        expect(tone.hz).toBeGreaterThan(40)
        expect(tone.hz * 2.67).toBeLessThan(8000)
        expect(tone.gain).toBeLessThan(0.08)
      }
      count++
    }
    expect(count).toBe(18 * 7)
  })
})
