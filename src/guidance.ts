import {
  type Loom,
  type Stitch,
  BLUE,
  predicted,
  double,
  fraction,
  harmonyBonus,
  PERFECT_BONUS
} from './stitch'
import { HZ, multiplier } from './physics'
import { score, pair, type Score } from './archive'
import { get, tr } from './ui'
import { releaseCue } from './wing-cue'

const meter = get('meter'),
  level = get('level'),
  zone = get('threshold')
const callout = get('callout')
const progress = get('progress')
const badges = Array.from({ length: 9 }, () => progress.appendChild(document.createElement('i')))
function set(id: string, value: string) {
  const e = get(id)
  if (e.textContent !== value) e.textContent = value
}
function impact(s: Stitch) {
  if (s.perfect) return tr('Perfect Symmetry!', '完美对称共振！')
  if (s.clutch) return tr('Clutch Rescue!', '惊险补翼！')
  if (s.rescue) return tr('Wing Rescued!', '补翼成功！')
  if (s.relay) return tr('Wings Joined!', '双翼合蝶！')
  if (s.solo) return tr('Gold secured', '金星入网')
  if (s.miss === 'early') return tr('Too early!', '收早了！')
  if (s.miss === 'late') return tr('Too far!', '贪远了！')
  return tr('Unstitched', '脱线')
}
function detail(s: Stitch, pilots: string, streak: number) {
  if (s.rescue) {
    const saved = streak ? tr(' · Streak saved +', ' · 保住连击 +') : tr(' · Rescue +', ' · 补翼 +')
    return pilots + saved + score(s.relay)
  }
  if (s.relay) {
    const solo = s.solo ? '★ +' + score(s.solo) + ' · ' : ''
    const extra = s.harmony ? tr(' · Harmony +', ' · 共振 +') + score(s.harmony) : ''
    return solo + tr('Duo +', '合蝶 +') + score(s.relay - s.harmony) + extra
  }
  switch (s.miss) {
    case 'blue':
      return '+' + score(s.solo) + tr(' · Reach farther for blue', ' · 再拉远点兜蓝星')
    case 'empty':
      return tr('Loop a star before returning', '先兜住星星再收针')
    case 'early':
      return tr('Hold longer on the next wing', '下一针多拉一点再松手')
    case 'late':
      return tr('Release sooner on the next wing', '下一针提前松手')
    default:
      return tr('Hold to draw an arc', '按住拉弧兜星')
  }
}
export function guidance(
  l: Loom,
  idx: number,
  source: Pick<Score, 'demo' | 'partner' | 'id'>,
  held: boolean
) {
  const f = l.frames[idx],
    last = l.stitches[f.gates - 1],
    g = l.patterns[f.gates]
  const wait = g ? g.start - idx : Infinity
  const age = last ? (idx - last.tick) / HZ : 0
  const result = last && age < 1.14
  const i = result && wait > 0.22 * HZ ? last.i : Math.min(f.gates, 8)
  set('solo', score(f.solo))
  set('relay', score(f.relay))
  set(
    'combo',
    (l.patterns[i].broken
      ? tr('Rescue', '补翼')
      : '×' + multiplier(f.streak + (i === f.gates ? 1 : 0)) * double(i)) +
      (f.streak ? '  ·  ' + tr('Streak ' + f.streak, f.streak + ' 连击') : '')
  )
  set('knots', f.knots + tr(' / 9 butterflies', ' / 9 只纸蝶'))
  set(
    'leg',
    (i >= 6
      ? tr('Finale ×2', '终章 ×2')
      : i >= 2
        ? tr('Distant stars', '远星挑战')
        : tr('First wings', '初展双翼')) +
      '   /   0' +
      (i + 1)
  )
  get('leg').className = i >= 6 ? 'final' : ''
  badges.forEach((b, k) => {
    const s = k < f.gates ? l.stitches[k] : null
    const state = s
      ? s.perfect
        ? 'perfect'
        : s.rescue
          ? 'mended'
          : s.relay
            ? 'knot'
            : s.solo
              ? 'hit'
              : 'miss'
      : k === f.gates
        ? 'next'
        : ''
    if (b.className !== state) b.className = state
  })
  callout.hidden = !result
  if (result) {
    const kind = last.relay ? 'relay' : last.solo ? 'core' : 'miss'
    const pilots = pair(source, tr('DEMO', '示范'))
    callout.dataset.kind = kind
    callout.className = last.perfect ? 'symmetric' : last.rescue ? 'saved' : ''
    set('impact', impact(last))
    set('bonus', detail(last, pilots, f.streak))
    callout.style.opacity = String(Math.min(1, (1.14 - age) * 4))
    callout.style.transform =
      'translate(-50%,' +
      Math.round(9 * Math.exp(-10 * age) - age * 6) +
      'px) scale(' +
      (1 + 0.1 * Math.exp(-8 * age)) +
      ')'
  }
  meter.hidden = !g || wait > HZ * 0.76
  if (meter.hidden) return
  const drawing = idx > g.start && f.origin >= 0
  const returning = drawing && f.release >= 0
  const safe = drawing && f.inZone
  const late = drawing && f.land > g.end
  const release = releaseCue(g, f)
  const urgent = release && g.end - f.land < 27
  const paired = drawing && !late && (!!(f.caught & BLUE) || predicted(f, g.link))
  const perfect = safe && paired && harmonyBonus(l, g, f) === PERFECT_BONUS
  const state = late ? 'late' : urgent ? 'urgent' : release ? 'ready' : ''
  if (meter.className !== state) meter.className = state
  let cue: string
  if (late) cue = held ? tr('Too far · Let go', '贪远了 · 先松手') : tr('Wait for the next wing', '等下一针')
  else if ((returning && !safe) || (!drawing && idx > g.start && f.early >= 0))
    cue = tr('Too early · Hold again!', '收早了 · 再按住！')
  else if (perfect)
    cue = returning ? tr('Wings in harmony…', '双翼共振中…') : tr('Aligned · Release!', '对齐了 · 松手共振！')
  else if (returning)
    cue = paired
      ? g.broken
        ? tr('Mending their wing…', '正在补织左翼…')
        : tr('Folding together…', '双翼收拢中…')
      : tr('Returning to the crease', '收针中')
  else if (urgent) cue = tr('Release now!', '马上松手！')
  else if (release)
    cue = !paired
      ? tr('Release to land', '松手收针')
      : g.broken
        ? tr('Release to rescue!', '松手补翼！')
        : tr('Release to fold!', '松手合蝶！')
  else if (safe) cue = tr('Keep holding for blue', '继续按住 · 兜蓝星')
  else if (wait > 0 && held) cue = tr('Keep holding', '继续按住')
  else if (wait > 0) cue = tr('Hold again', '再按住 · 接下一针')
  else if (!drawing)
    cue = g.broken
      ? tr('Hold to rescue their wing', '按住兜孤星 · 补翼')
      : tr('Hold to draw your wing', '按住拉弧兜星')
  else
    cue = g.broken
      ? tr('Hold · Catch the stray star', '按住 · 兜住断翼孤星')
      : tr('Hold until the ring is gold', '继续按住 · 等环变金')
  set('chargeLabel', cue)
  const gold = drawing ? g.gold.filter((s, j) => f.caught & (1 << j) || (safe && predicted(f, s))).length : 0
  set('percent', '★ ' + gold + '/' + g.gold.length)
  const left = fraction(g, g.open)
  zone.style.left = left * 100 + '%'
  level.style.transform = 'scaleX(' + Math.min(1, drawing ? f.reserve : 0) + ')'
  meter.dataset.link = paired ? 'yes' : 'no'
  meter.dataset.harmony = perfect && release ? 'yes' : 'no'
}
