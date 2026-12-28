import { rescueList, type Pattern } from './stitch.ts'
import { score } from './archive.ts'

export type HandoffState = 'zero' | 'one' | 'many' | 'retry'

export type HandoffCopy = {
  state: HandoffState
  intact: number
  gaps: number
  missing: string
  tag: string
  rule: string
  action: string
}

export function handoffCopy(
  patterns: Pattern[],
  retrying: boolean,
  priorRelay: number,
  zh: boolean
): HandoffCopy {
  const broken = patterns.filter(g => g.broken)
  const gaps = broken.length
  const intact = patterns.length - gaps
  const missing = rescueList(broken.reduce((m, g) => m | (1 << g.i), 0))
  const state: HandoffState = retrying ? 'retry' : gaps === 0 ? 'zero' : gaps === 1 ? 'one' : 'many'
  const t = (en: string, cn: string) => (zh ? cn : en)
  const tag = retrying
    ? t('Retry · Same blue wing', '重试 · 沿用同一只蓝翼')
    : t('Handoff · Gold becomes blue', '交棒 · 金翼化作蓝翼')
  const rule = retrying
    ? t(
        'Same blue wing, fresh try. Trace it in gold to fold a butterfly.',
        '沿用刚才的蓝翼重飞；沿着它画出你的金翼，两翼合蝶。'
      )
    : t(
        'Their gold wing is now your blue wing. Trace it in gold to fold a butterfly.',
        '上一棒画的金翼，现在就是你的蓝翼；沿着它画出你的金翼，两翼合蝶。'
      )
  let action: string
  if (retrying) {
    if (gaps === 0) {
      action =
        priorRelay > 0
          ? t(
              'Retry same wing · 9/9 intact · Goal: beat ' + score(priorRelay) + ' relay',
              '同翼重飞 · 9/9 完整蓝翼，目标：超过刚才的接力分 ' + score(priorRelay)
            )
          : t(
              'Retry same wing · 9/9 intact · Goal: trace blue to score a duo relay',
              '同翼重飞 · 9/9 完整蓝翼，目标：沿着蓝翼合蝶冲高分'
            )
    } else if (gaps === 1) {
      action = t(
        'Retry same wing · ' + intact + '/9 left · Goal: mend stitch ' + missing,
        '同翼重飞 · 留下 ' + intact + ' 处翼，目标：补翼第 ' + missing + ' 针'
      )
    } else if (gaps <= 3) {
      action = t(
        'Retry same wing · ' + intact + '/9 left · Goal: mend ' + gaps + ' gaps (' + missing + ')',
        '同翼重飞 · 留下 ' + intact + ' 处翼，目标：补齐 ' + gaps + ' 处缺翼（第 ' + missing + ' 针）'
      )
    } else {
      action = t(
        'Retry same wing · ' + intact + '/9 left · Goal: mend ' + gaps + ' missing wings',
        '同翼重飞 · 留下 ' + intact + ' 处翼，目标：兜住孤星补齐 ' + gaps + ' 处缺翼'
      )
    }
  } else if (gaps === 0) {
    action =
      priorRelay > 0
        ? t(
            'All 9 wings intact · Goal: beat the ' + score(priorRelay) + ' relay score together',
            '上一棒留下 9 处完整翼 · 目标：一起超过刚才的接力分 ' + score(priorRelay)
          )
        : t(
            'All 9 wings intact · Goal: trace the blue wing to score a duo relay',
            '上一棒留下 9 处完整翼 · 目标：沿着蓝翼合蝶，拿下双人接力分'
          )
  } else if (gaps === 1) {
    action = t(
      'Left ' + intact + '/9 wings · Goal: mend stitch ' + missing + ' together',
      '上一棒留下 ' + intact + ' 处翼 · 目标：补翼第 ' + missing + ' 针，替上一棒补齐'
    )
  } else if (gaps <= 3) {
    action = t(
      'Left ' + intact + '/9 wings · Goal: mend ' + gaps + ' missing wings (' + missing + ')',
      '上一棒留下 ' + intact + ' 处翼 · 目标：补齐 ' + gaps + ' 处缺翼（第 ' + missing + ' 针）'
    )
  } else {
    action = t(
      'Left ' + intact + '/9 wings · Goal: catch stray stars to mend ' + gaps + ' wings',
      '上一棒留下 ' + intact + ' 处翼 · 目标：兜住孤星，补齐 ' + gaps + ' 处缺翼'
    )
  }
  return { state, intact, gaps, missing, tag, rule, action }
}

export function resultInvite(hits: number, knots: number, zh: boolean): string {
  const t = (en: string, cn: string) => (zh ? cn : en)
  // A gold-only catch also leaves a usable wing. Count only actual gaps.
  const gaps = Math.max(0, 9 - hits)
  if (!knots) return t('Try again? Let go when the ring turns gold.', '再试一次？等环变金就松手。')
  if (gaps === 1) return t('I missed one wing. Can you mend it?', '我落下了一只翅膀，能帮我补上吗？')
  if (gaps > 1)
    return t('Can you mend my ' + gaps + ' missing wings?', '还有 ' + gaps + ' 只翅膀，能帮我补上吗？')
  return t('I folded the left wing. Can you make it fly?', '我折好了左翼，你能让它飞起来吗？')
}
