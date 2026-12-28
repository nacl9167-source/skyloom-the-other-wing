import { describe, it, expect } from 'vitest'
import { at, frame, fps, seconds, cues, subtitles, cutList, sourceSeconds } from '../tools/film-plan.mjs'
import { END, HZ } from '../src/physics'
import { HITSTOP, harmonyBonus, PERFECT_BONUS } from '../src/stitch'
import { takes, models, resultOf } from '../tools/wing-runs.mjs'
import { loopRate, loops } from '../tools/loop-plan.mjs'

describe('One continuous capture, edited at native speed', () => {
  it('puts every edge on a presentation boundary and finishes with a release', () => {
    for (const { edges } of takes) {
      expect(edges[0]).toBe(0)
      expect(
        edges.every((t, i) => t >= 0 && t < END && t % (HZ / fps) === 0 && (!i || edges[i - 1] < t))
      ).toBe(true)
      expect(edges.length % 2).toBe(0)
    }
    expect(at.starts).toHaveLength(4)
    expect(at.starts.every((t, i) => !i || (t - at.starts[i - 1]) * HZ > END)).toBe(true)
  })
  it('compares contrasting strategies on an identical left wing', () => {
    const [, , mirror, wide] = models
    expect(Array.from(mirror.ghost)).toEqual(Array.from(wide.ghost))
    expect(wide.stitches[0]).toMatchObject({ solo: 390, relay: 230, perfect: false })
    expect(mirror.stitches[0]).toMatchObject({ solo: 210, relay: 480, perfect: true })
    expect(resultOf(mirror.frames.at(-1))).toEqual([9, 9, 8680, 17280, 0, 0, 511])
    expect(resultOf(wide.frames.at(-1))).toEqual([9, 9, 8860, 17030, 0, 0, 510])
  })
  it('records a real tear, clutch, preserved multiplier and lead change', () => {
    expect(models[0].stitches[2]).toMatchObject({ closed: false, miss: 'late' })
    const rescue = models[1]
    expect(rescue.stitches[2]).toMatchObject({ clutch: true, relay: 80 })
    expect(rescue.frames[rescue.stitches[2].tick].streak).toBe(2)
    expect(rescue.stitches[3].relay).toBe(960)
    expect(rescue.frames[END].relay).toBe(14960)
    const clean = models[2]
    expect(clean.frames[clean.stitches[7].tick].relay).toBeLessThan(14960)
    expect(clean.frames[END].relay).toBeGreaterThan(14960)
  })
  it('opens on the alignment, 50 ms hitstop and fold, then shows the entire finale', () => {
    const [hook] = cutList
    const lead = models[0]
    const tip = takes[0].edges[1]
    expect(harmonyBonus(lead, lead.patterns[0], lead.frames[tip])).toBe(PERFECT_BONUS)
    const inClip = tick => frame(at.starts[0]) + tick / (HZ / fps) - hook.source
    expect(inClip(tip)).toBeGreaterThan(0)
    expect(HITSTOP / HZ).toBe(0.05)
    expect(inClip(lead.stitches[0].tick + HITSTOP) + frame(0.8)).toBeLessThan(hook.length)
    expect(hook.length).toBeLessThanOrEqual(frame(5))
    const end = cutList.find(c => c.name === 'finale')
    expect(end.source + end.length).toBe(frame(at.starts[2] + 36))
    expect(end.source).toBeLessThan(frame(at.starts[2]) + models[2].patterns[6].start / (HZ / fps))
    expect(cutList.map(c => c.view)).toEqual(expect.arrayContaining(['split', 'wall', 'poster', 'proof']))
  })
  it('covers the edit without time stretching or reused pictures', () => {
    let n = 0
    const sources = new Set()
    for (const c of cutList) {
      expect(c.start).toBe(n)
      expect(c.source).toBeGreaterThanOrEqual(0)
      expect(c.source + c.length).toBeLessThanOrEqual(frame(sourceSeconds))
      for (let j = 0; j < c.length; j++) sources.add(c.source + j)
      n += c.length
    }
    expect(n).toBe(sources.size)
    expect(n).toBe(5550)
    expect(seconds).toBe(92.5)
  })
  it('aligns every line of English with its visible frame range', () => {
    const blocks = subtitles().trim().split(/\n\n/)
    expect(blocks).toHaveLength(cues.length)
    for (const [i, [a, b, text]] of cues.entries()) {
      expect(a).toBe(i ? cues[i - 1][1] : 0)
      expect(b - a).toBeGreaterThan(1.25)
      expect(b * fps).toBe(frame(b))
      expect(text.length / (b - a)).toBeLessThan(18)
      expect(blocks[i].split('\n')[2]).toBe(text)
    }
    expect(cues.at(-1)[1]).toBe(seconds)
  })
  it('uses consecutive pictures across each GIF boundary and preserves one 50 ms hitstop', () => {
    expect(loops).toHaveLength(3)
    for (const { frames } of loops) {
      expect(frames[0].n - frames.at(-1).n).toBe(fps / loopRate)
      expect(frames[0].message).toBe(frames.at(-1).message)
      expect(
        frames.every(({ n, next }) =>
          [n, next ?? n].every(f => Number.isInteger(f) && f >= 0 && f < frame(seconds))
        )
      ).toBe(true)
      expect(frames.some(f => f.alpha > 0 && f.alpha < 1)).toBe(true)
    }
    const hook = cutList[0]
    const hit = frame(at.starts[0]) - hook.source + models[0].stitches[0].tick / (HZ / fps)
    const hold = loops[0].frames.filter(f => f.n >= hit && f.n < hit + HITSTOP / (HZ / fps))
    expect(hold.length / loopRate).toBe(0.05)
    expect(loops[1].frames.some(f => f.n === frame(31.25))).toBe(true)
    expect(loops[2].frames.some(f => f.n >= frame(60.5))).toBe(true)
  })
})
