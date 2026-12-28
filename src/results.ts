import { type Archive, type RecordData, standing, score, pair } from './archive'
import { drawCode, receipt, challengeURL } from './ticket'
import { get, tr, zh } from './ui'
import { resultInvite } from './handoff-copy'
export const scan = get<HTMLDialogElement>('scan')
const code = get<HTMLCanvasElement>('code')
const switcher = get('switchCode')
let card = '',
  url = '',
  challenge = false
function renderCode() {
  const payload = challenge ? url : card
  drawCode(code, payload)
  get('codeTitle').textContent = challenge
    ? tr('Same-wing challenge', '挑战同一左翼')
    : tr('Offline score card', '离线成绩卡')
  switcher.hidden = !url
  switcher.textContent = challenge ? tr('Score card', '切换成绩卡') : tr('Challenge link', '切换挑战链接')
  get('qrTap').setAttribute('aria-label', tr('Enlarge QR code', '放大二维码'))
}
switcher.onclick = () => {
  challenge = !challenge
  renderCode()
}
get('qrTap').onclick = () => {
  const big = get<HTMLCanvasElement>('bigCode')
  big.width = code.width
  big.height = code.height
  big.getContext('2d')!.drawImage(code, 0, 0)
  get('scanLabel').textContent = get('codeTitle').textContent
  get('scanCaption').textContent = challenge
    ? tr('Open on a phone that can reach this site.', '请用能访问本站的手机扫码。')
    : tr('Scan as text. No signal needed.', '手机扫码读取文字，无需网络。')
  scan.showModal()
}
get('closeScan').onclick = () => scan.close()
export function showResult(book: Archive, r: RecordData) {
  get('total').textContent = score(r.solo + r.relay)
  const retry = !!r.practice || (!r.solo && !r.relay)
  get('finish').classList.toggle('retry', retry)
  get('nextLabel').textContent = tr('Next pilot', '交给下一棒')
  get('inviteWing').textContent = resultInvite(r.hits, r.knots, zh)
  for (const by of ['solo', 'relay'] as const) {
    const { rank, gap } = standing(book, r, by)
    const prefix = by === 'solo' ? 'solo' : 'duo'
    get(prefix + 'Rank').textContent = rank ? '#' + rank : '—'
    const note = get(prefix + 'Gap')
    note.classList.toggle('best', rank === 1)
    if (r.practice) {
      note.textContent = tr('Practice only · Vary the timing', '固定节奏练习 · 变换节奏再冲榜')
    } else if (!r[by]) {
      note.textContent =
        by === 'solo'
          ? tr('Unranked · Loop a gold star', '未上榜 · 兜住金星，亮金时松手')
          : tr('Unranked · Catch the blue star', '未上榜 · 兜住蓝星并收针合蝶')
    } else if (!rank) note.textContent = tr('Unranked', '未上榜')
    else if (rank === 1) note.textContent = tr('New daily best!', '今日新纪录！')
    else
      note.textContent =
        gap === 0
          ? tr('Tied on points', '与上一名同分')
          : tr(score(gap) + ' pts behind #' + (rank - 1), '距上一名 ' + score(gap) + ' 分')
  }
  const value = receipt(r)
  if (card !== value) {
    challenge = false
    card = value
    url = challengeURL(r, location.href)
  }
  get('print').setAttribute(
    'aria-label',
    tr('Sky Loom Poster', '天空织物海报') + ' · ' + pair(r, tr('DEMO', '示范'))
  )
  renderCode()
}
