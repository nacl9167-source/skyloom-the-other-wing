import { describe, expect, it } from 'vitest'
import { END, type Tape } from '../src/physics'
import { demoWing, loom, pilot, tape } from '../src/stitch'
import { blank, handoff, saveFlight } from '../src/archive'
import { handoffCopy, resultInvite } from '../src/handoff-copy'

function makePriorWithGaps(gapIndices: number[], margin = 0.32): Tape {
  const base = pilot(margin)
  const patterns = loom({ input: tape(), prior: demoWing(), demo: true }, false).patterns
  const edges: number[] = []
  for (let i = 0; i < patterns.length; i++) {
    if (gapIndices.includes(i)) continue
    edges.push(base.edges[i * 2], base.edges[i * 2 + 1])
  }
  return tape(edges)
}

describe('Handoff inheritance and goal copy', () => {
  it('explains the gold-to-blue inheritance and beats prior relay when zero wings are missing (EN & ZH)', () => {
    const book = blank()
    const first = { input: demoWing(), prior: demoWing(), demo: true }
    const firstLoom = loom(first)
    const saved = saveFlight(book, first, firstLoom.frames[END], 1000, firstLoom.frames[END].joined)
    const nextSession = { ...handoff(book, demoWing), input: tape() }
    const nextLoom = loom(nextSession, false)

    expect(saved.hits).toBe(9)
    expect(saved.relay).toBeGreaterThan(0)
    expect(nextLoom.patterns.filter(g => g.broken)).toHaveLength(0)

    const zh = handoffCopy(nextLoom.patterns, false, saved.relay, true)
    expect(zh.state).toBe('zero')
    expect(zh.intact).toBe(9)
    expect(zh.gaps).toBe(0)
    expect(zh.rule).toBe('上一棒画的金翼，现在就是你的蓝翼；沿着它画出你的金翼，两翼合蝶。')
    expect(zh.action).toContain('9 处完整翼')
    expect(zh.action).toContain('一起超过刚才的接力分')
    expect(zh.action).toContain('17,280')

    const en = handoffCopy(nextLoom.patterns, false, saved.relay, false)
    expect(en.state).toBe('zero')
    expect(en.intact).toBe(9)
    expect(en.gaps).toBe(0)
    expect(en.rule).toContain('gold wing is now your blue wing')
    expect(en.rule).toContain('fold a butterfly')
    expect(en.action).toContain('All 9 wings intact')
    expect(en.action).toContain('beat the 17,280 relay score together')

    const zhZeroRelay = handoffCopy(nextLoom.patterns, false, 0, true)
    const enZeroRelay = handoffCopy(nextLoom.patterns, false, 0, false)
    expect(zhZeroRelay.action).not.toContain('超过刚才的接力分 0')
    expect(enZeroRelay.action).not.toContain('beat the 0')
  })

  it('never counts gold-only usable wings as missing gaps across settlement and handoff', () => {
    const book = blank()
    // Releasing near the inner edge of the return gate catches gold stars without blue on 8/9 stitches.
    const first = { input: pilot(0.95), prior: demoWing(), demo: true }
    const firstLoom = loom(first)
    const goldOnly = firstLoom.stitches.filter(s => s.miss === 'blue' && s.solo > 0)
    expect(goldOnly.length).toBeGreaterThanOrEqual(6)

    const saved = saveFlight(book, first, firstLoom.frames[END], 1000, firstLoom.frames[END].joined)
    const nextLoom = loom({ ...handoff(book, demoWing), input: tape() }, false)
    const actualGaps = nextLoom.patterns.filter(g => g.broken).length

    expect(saved.hits).toBe(9)
    expect(saved.knots).toBeLessThan(9)
    expect(actualGaps).toBe(9 - saved.hits)
    expect(actualGaps).toBe(0)

    const zh = handoffCopy(nextLoom.patterns, false, saved.relay, true)
    const en = handoffCopy(nextLoom.patterns, false, saved.relay, false)
    expect(zh.state).toBe('zero')
    expect(zh.gaps).toBe(0)
    expect(zh.intact).toBe(9)
    expect(en.state).toBe('zero')
    expect(resultInvite(saved.hits, saved.knots, true)).toBe('我折好了左翼，你能让它飞起来吗？')
    expect(resultInvite(saved.hits, saved.knots, false)).toBe('I folded the left wing. Can you make it fly?')

    // Dropping one stitch alongside gold-only wings still counts only that single real gap.
    const mixedBook = blank()
    const mixedRun = { input: makePriorWithGaps([2], 0.95), prior: demoWing(), demo: true }
    const mixedLoom = loom(mixedRun)
    const mixedSaved = saveFlight(
      mixedBook,
      mixedRun,
      mixedLoom.frames[END],
      2000,
      mixedLoom.frames[END].joined
    )
    const mixedNext = loom({ ...handoff(mixedBook, demoWing), input: tape() }, false)
    expect(mixedSaved.hits).toBe(8)
    expect(mixedNext.patterns.filter(g => g.broken).map(g => g.i)).toEqual([2])
    const mixedZh = handoffCopy(mixedNext.patterns, false, mixedSaved.relay, true)
    const mixedEn = handoffCopy(mixedNext.patterns, false, mixedSaved.relay, false)
    expect(mixedZh.state).toBe('one')
    expect(mixedZh.intact).toBe(8)
    expect(mixedZh.gaps).toBe(1)
    expect(mixedEn.state).toBe('one')
    expect(mixedEn.action).toContain('8/9')
  })

  it('highlights the exact stitch to mend when exactly one wing is missing (EN & ZH)', () => {
    const book = blank()
    const oneGap = makePriorWithGaps([2])
    const first = { input: oneGap, prior: demoWing(), demo: true }
    const firstLoom = loom(first)
    const saved = saveFlight(book, first, firstLoom.frames[END], 1000, firstLoom.frames[END].joined)
    const nextLoom = loom({ ...handoff(book, demoWing), input: tape() }, false)

    expect(saved.hits).toBe(8)
    expect(nextLoom.patterns.filter(g => g.broken).map(g => g.i)).toEqual([2])

    const zh = handoffCopy(nextLoom.patterns, false, saved.relay, true)
    expect(zh.state).toBe('one')
    expect(zh.intact).toBe(8)
    expect(zh.gaps).toBe(1)
    expect(zh.missing).toBe('03')
    expect(zh.action).toContain('上一棒留下 8 处翼')
    expect(zh.action).toMatch(/补翼.*03/)

    const en = handoffCopy(nextLoom.patterns, false, saved.relay, false)
    expect(en.state).toBe('one')
    expect(en.intact).toBe(8)
    expect(en.gaps).toBe(1)
    expect(en.action).toContain('Left 8/9 wings')
    expect(en.action).toContain('03')

    expect(resultInvite(saved.hits, saved.knots, true)).toBe('我落下了一只翅膀，能帮我补上吗？')
    expect(resultInvite(saved.hits, saved.knots, false)).toBe('I missed one wing. Can you mend it?')
  })

  it('reports intact and missing wing counts for multiple gaps and all-broken handoffs (EN & ZH)', () => {
    for (const [indices, expectedIntact, listVisible] of [
      [[1, 4], 7, true],
      [[0, 2, 4, 6, 8], 4, false],
      [[0, 1, 2, 3, 4, 5, 6, 7, 8], 0, false]
    ] as const) {
      const book = blank()
      const priorInput = makePriorWithGaps([...indices])
      const first = { input: priorInput, prior: demoWing(), demo: true }
      const firstLoom = loom(first)
      const saved = saveFlight(book, first, firstLoom.frames[END], 1000, firstLoom.frames[END].joined)
      const nextLoom = loom({ ...handoff(book, demoWing), input: tape() }, false)

      expect(saved.hits).toBe(expectedIntact)
      expect(nextLoom.patterns.filter(g => g.broken)).toHaveLength(indices.length)

      const zh = handoffCopy(nextLoom.patterns, false, saved.relay, true)
      const en = handoffCopy(nextLoom.patterns, false, saved.relay, false)
      expect(zh.state).toBe('many')
      expect(en.state).toBe('many')
      expect(zh.intact).toBe(expectedIntact)
      expect(zh.gaps).toBe(indices.length)
      expect(zh.action).toContain('上一棒留下 ' + expectedIntact + ' 处翼')
      expect(zh.action).toContain(String(indices.length) + ' 处缺翼')
      expect(en.action).toContain('Left ' + expectedIntact + '/9 wings')
      expect(en.action).toContain(String(indices.length))
      if (listVisible) {
        expect(zh.action).toContain('02 · 05')
        expect(en.action).toContain('02 · 05')
      }
      if (saved.knots > 0) {
        expect(resultInvite(saved.hits, saved.knots, true)).toContain(String(indices.length))
        expect(resultInvite(saved.hits, saved.knots, false)).toContain(String(indices.length))
      } else {
        expect(resultInvite(saved.hits, saved.knots, true)).toContain('再试一次')
        expect(resultInvite(saved.hits, saved.knots, false)).toContain('Try again')
      }
    }
  })

  it('distinguishes retry mode from a new handoff across intact and broken wings (EN & ZH)', () => {
    const intactLoom = loom({ input: tape(), prior: demoWing(), demo: true }, false)
    const zhRetryScore = handoffCopy(intactLoom.patterns, true, 14960, true)
    const enRetryScore = handoffCopy(intactLoom.patterns, true, 14960, false)
    expect(zhRetryScore.state).toBe('retry')
    expect(zhRetryScore.tag).toContain('重试')
    expect(zhRetryScore.rule).toContain('沿用刚才的蓝翼重飞')
    expect(zhRetryScore.action).toContain('14,960')
    expect(enRetryScore.state).toBe('retry')
    expect(enRetryScore.tag).toContain('Retry')
    expect(enRetryScore.rule).toContain('Same blue wing')
    expect(enRetryScore.action).toContain('14,960')

    const zhRetryZero = handoffCopy(intactLoom.patterns, true, 0, true)
    const enRetryZero = handoffCopy(intactLoom.patterns, true, 0, false)
    expect(zhRetryZero.action).not.toContain('超过刚才的接力分 0')
    expect(enRetryZero.action).not.toContain('beat 0')

    const oneGapLoom = loom({ input: tape(), prior: makePriorWithGaps([2]), demo: false }, false)
    const zhRetryOne = handoffCopy(oneGapLoom.patterns, true, 1200, true)
    const enRetryOne = handoffCopy(oneGapLoom.patterns, true, 1200, false)
    expect(zhRetryOne.state).toBe('retry')
    expect(zhRetryOne.gaps).toBe(1)
    expect(zhRetryOne.action).toContain('8 处翼')
    expect(zhRetryOne.action).toContain('03')
    expect(enRetryOne.action).toContain('8/9')
    expect(enRetryOne.action).toContain('03')

    const manyGapLoom = loom({ input: tape(), prior: makePriorWithGaps([0, 3, 5, 8]), demo: false }, false)
    const zhRetryMany = handoffCopy(manyGapLoom.patterns, true, 0, true)
    const enRetryMany = handoffCopy(manyGapLoom.patterns, true, 0, false)
    expect(zhRetryMany.state).toBe('retry')
    expect(zhRetryMany.gaps).toBe(4)
    expect(zhRetryMany.action).toContain('5 处翼')
    expect(zhRetryMany.action).toContain('4 处缺翼')
    expect(enRetryMany.action).toContain('5/9')
    expect(enRetryMany.action).toContain('4 missing wings')
  })
})
