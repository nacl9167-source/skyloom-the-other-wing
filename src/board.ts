import { rescueList } from './stitch'
import {
  currentBoard,
  dateKey,
  pilotNumber,
  pair,
  read,
  restore,
  score,
  SLOT,
  type Archive,
  type Track
} from './archive'
import { openFeed, type AudienceEvent } from './events'
import { get, syncLanguage, tr } from './ui'

export const board = get<HTMLDialogElement>('board')
export const projecting = new URLSearchParams(location.search).get('board') === 'live'

export function showBoard(book: Archive) {
  for (const by of ['solo', 'relay'] as Track[]) {
    const list = currentBoard(book, Date.now(), by)
    const table = get(by === 'solo' ? 'soloRows' : 'duoRows')
    const limit = projecting && document.body.classList.contains('racing') ? 3 : 10
    table.replaceChildren(
      ...list.slice(0, limit).map((r, i) => {
        const row = document.createElement('tr')
        row.classList.toggle('personal', r.id === book.runs[0]?.id)
        const name = by === 'solo' ? pilotNumber(r.id) : pair(r, tr('DEMO', '示范'))
        for (const value of [String(i + 1).padStart(2, '0'), name, score(r[by])])
          row.insertCell().textContent = value
        if (by === 'relay' && r.rescued) {
          const badge = row.cells[1].appendChild(document.createElement('small'))
          badge.className = 'rescued'
          badge.textContent =
            (r.clutch ? tr('✦ Clutch Rescue ', '✦ 惊险补翼 ') : tr('✦ Rescued ', '✦ 补翼 ')) +
            rescueList(r.clutch || r.rescued)
        }
        return row
      })
    )
    get(by === 'solo' ? 'soloEmpty' : 'duoEmpty').hidden = !!list.length
  }
  if (projecting) {
    const today = dateKey()
    get('wallDate').textContent = today.replaceAll('-', ' / ')
    const r = book.runs[0],
      latest = get('latest')
    latest.parentElement!.hidden =
      !r ||
      r.practice ||
      dateKey(r.time) !== today ||
      !r.relay ||
      !currentBoard(book, Date.now(), 'relay').length
    latest.textContent = latest.parentElement!.hidden
      ? ''
      : pair(r, tr('DEMO', '示范')) +
        '   ·   ' +
        score(r.relay) +
        tr(' duo points', ' 接力分') +
        '   ·   ' +
        r.knots +
        tr(r.knots === 1 ? ' butterfly' : ' butterflies', ' 只纸蝶')
  }
  if (!board.open) board.showModal()
}

export function projectBoard() {
  document.body.classList.add('projecting')
  board.oncancel = e => e.preventDefault()
  const cast = get('cast')
  const track = get('castTrack')
  const jewels = Array.from({ length: 9 }, (_, i) => {
    const e = track.appendChild(document.createElement('span'))
    e.textContent = String(i + 1)
    return e
  })
  let day = '',
    current: AudienceEvent | undefined,
    seen = 0
  const render = (s: AudienceEvent) => {
    const old = current
    current = s
    const racing = s.kind !== 'idle'
    const changed = document.body.classList.contains('racing') !== racing
    document.body.classList.toggle('racing', racing)
    cast.hidden = !racing
    if (changed) showBoard(restore(read(SLOT)))
    if (!racing) return
    const waiting = s.kind === 'wait'
    const last = s.gate === 9
    const end = s.final || s.kind === 'finish'
    const record = s.record && end && s.relay > 0
    cast.className = 'wallOnly' + (last ? ' sprint' : '') + (record ? ' record' : '')
    if (old?.id !== s.id || old.gate !== s.gate || old.final !== s.final) {
      cast.animate(
        [
          { transform: 'scale(.98)', opacity: 0.78 },
          { transform: 'scale(1)', opacity: 1 }
        ],
        { duration: 330, easing: 'ease-out' }
      )
      if (end && last)
        track.animate(
          [
            { filter: 'brightness(2)', transform: 'scale(1.03)' },
            { filter: 'brightness(1)', transform: 'none' }
          ],
          { duration: 930, iterations: 2 }
        )
    }
    get('castPair').textContent = pair(s, tr('DEMO', '示范'))
    get('onAir').textContent = waiting
      ? tr('NEXT UP', '即将起飞')
      : end
        ? tr('FINISH', '抵达终点')
        : tr('LIVE', '正在飞行')
    get('castStage').textContent = last
      ? tr('FINAL GATE', '终局共振')
      : s.gate > 6
        ? tr('FINAL SPRINT', '冲刺阶段')
        : s.gate > 3
          ? tr('DRAW WIDE', '远星挑战')
          : tr('TAKE FLIGHT', '启航')
    get('castGate').textContent = waiting
      ? tr('Take the baton', '接过上一棒')
      : record
        ? tr('New duo record!', '双人新纪录！')
        : end
          ? !s.hits
            ? tr('Try again!', '再来一局！')
            : tr('Relay complete', '接力完成')
          : tr('STITCH ', '第 ') + s.gate + tr(' / 9', ' / 9 针')
    get('castCombo').textContent = '×' + s.factor
    get('castKnots').textContent = s.knots + ' / 9'
    get('castRelay').textContent = score(s.relay)
    get('castFinal').textContent =
      end && !s.relay
        ? s.hits
          ? tr('CATCH THE BLUE STAR', '兜住蓝星再收针')
          : tr('HOLD AND RELEASE', '按住兜星，松手收针')
        : s.perfect
          ? tr('PERFECT SYMMETRY', '完美对称共振')
          : s.clutch
            ? tr('CLUTCH RESCUE · STREAK SAVED', '惊险补翼 · 保住连击')
            : s.saved
              ? tr('WING RESCUED', '补翼成功')
              : s.broken && !end
                ? tr('REACH FOR THE STRAY STAR', '捞取孤星 · 守住连击')
                : last && !end
                  ? tr('DOUBLE POINTS · ONE LAST WING', '最后一针 · 双倍得分')
                  : s.streak > 1
                    ? s.streak + tr(' WING STREAK', ' 蝶连击')
                    : tr('Draw an arc around the blue star.', '沿着蓝丝，兜住蓝星。')
    jewels.forEach(
      (e, i) =>
        (e.className =
          s.mask & (1 << i)
            ? 'tied'
            : s.hits & (1 << i)
              ? 'passed'
              : i === s.gate - 1 && !end
                ? 'current'
                : i < s.gate - 1 || end
                  ? 'miss'
                  : '')
    )
  }
  const refresh = () => {
    day = dateKey()
    syncLanguage()
    document.title = tr('SKYLOOM · Spectator', 'SKYLOOM · 观众副屏')
    showBoard(restore(read(SLOT)))
    if (current) render(current)
  }
  openFeed(s => {
    seen = Date.now()
    render(s)
  })
  window.addEventListener('storage', e => {
    if (e.key === SLOT || e.key === 'skyloom.lang' || e.key === null) refresh()
  })
  window.addEventListener('pageshow', refresh)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh()
  })
  window.setInterval(() => {
    if (day !== dateKey()) refresh()
    if (current && current.kind !== 'idle' && Date.now() - seen > 9000) render({ ...current, kind: 'idle' })
  }, 1000)
  refresh()
}
