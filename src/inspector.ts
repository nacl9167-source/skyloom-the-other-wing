import { END, HZ, type Params, type Frame, type Session } from './physics'
import { type Archive, pilotNumber, score } from './archive'
import { loom, type Loom } from './stitch'
import { diagnose } from './lab'
import { lab } from './operator'
import { get, icon, tr } from './ui'
import type { Trials } from './trials'

const select = get<HTMLSelectElement>('recording')
const scrub = get<HTMLInputElement>('scrub')
const names = ['gravity', 'lift', 'flow'] as const
const knobs = names.map(k => get<HTMLInputElement>(k))
const play = get('play')
const change = (frame: Frame) => score(frame.solo + frame.relay)
export class Inspector {
  panel = get('inspector')
  flight!: Loom
  input!: Session['input']
  changed?: Loom
  cursor = 0
  playing = false
  private subframe = 0
  private sessions: Session[] = []
  constructor(private readonly trials: Trials) {
    const freeze = () => this.pause()
    get('clearTrials').onclick = () => {
      this.trials.clear()
      this.stats()
    }
    get('diagnose').onclick = () => {
      this.pause()
      const result = diagnose()
      get('beforeFree').textContent = result.before + ' / ' + result.rows.length
      get('afterFree').textContent = result.after + ' / ' + result.rows.length
      for (const field of ['before', 'after'] as const) {
        get(field === 'before' ? 'oldBars' : 'newBars').replaceChildren(
          ...result.rows.map((r, i) => {
            const bar = document.createElement('i')
            bar.style.height = 3 + r[field] * 9 + '%'
            bar.className = r[field] >= 8 ? 'unearned' : ''
            bar.title = i + 1 + ' · ' + r[field] + '/9'
            return bar
          })
        )
      }
      get('chaseResult').textContent =
        tr('Active route wins by 3+ knots', '主动借风领先至少 3 结') +
        '   ·   ' +
        result.advantage +
        ' / ' +
        result.rows.length
      lab.showModal()
    }
    get('closeLab').onclick = () => lab.close()
    select.onchange = () => this.load()
    scrub.oninput = () => {
      freeze()
      this.cursor = Number(scrub.value)
    }
    get('back').onclick = () => {
      freeze()
      this.cursor = Math.max(0, this.cursor - 1)
    }
    get('step').onclick = () => {
      freeze()
      this.cursor = Math.min(END, this.cursor + 1)
    }
    play.onclick = () => {
      if (this.cursor === END) this.cursor = 0
      this.playing = !this.playing
      icon(play.firstElementChild!, this.playing ? 'pause' : 'play')
    }
    get('defaults').onclick = () => this.restore()
    get('compare').onclick = () => this.compare()
    knobs.forEach(
      k =>
        (k.oninput = () => {
          this.update()
          if (this.changed) this.compare()
        })
    )
  }
  private pause() {
    this.playing = false
    this.subframe = 0
    icon(play.firstElementChild!, 'play')
  }
  private stats() {
    const a = this.trials.counts
    const seconds = (ticks: number) => (ticks ? (ticks / HZ).toFixed(2) + tr(' s', ' 秒') : '—')
    const rate = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(1) + '%  ·  ' + n + '/' + d : '—')
    const points = (sum: number, best: number) =>
      a.finished ? score(Math.round(sum / a.finished)) + ' / ' + score(best) : '—'
    get('plays').textContent = score(a.plays) + tr(a.plays === 1 ? ' start' : ' starts', ' 局')
    get('localOnly').textContent = this.trials.local
      ? tr('On this device only', '仅存本机 · 匿名汇总')
      : tr('This tab only', '存储不可用 · 仅本页')
    const rows = [
      [tr('Starts / finishes', '开局 / 完赛'), a.plays + ' / ' + a.finished],
      [
        tr('First fold / mean', '首蝶耗时 · 首次 / 平均'),
        seconds(a.firstTick) + ' / ' + seconds(a.firstSum / a.reached)
      ],
      [tr('Flights with a fold', '有合蝶的局数'), rate(a.reached, a.plays)],
      [tr('Early / too far / idle', '早收 / 贪远 / 未起笔'), [a.early, a.late, a.idle].join(' / ')],
      [tr('Empty / missed blue', '空圈 / 漏蓝星'), a.empty + ' / ' + a.blue],
      [tr('Solo mean / best', '个人 · 均分 / 最高'), points(a.solo, a.bestSolo)],
      [tr('Duo mean / best', '接力 · 均分 / 最高'), points(a.duo, a.bestDuo)],
      [tr('Perfect / intact', '完美共振 / 正常针'), rate(a.perfect, a.eligible)],
      [tr('Wings rescued', '成功补翼'), String(a.rescued)],
      [tr('Voluntary retries', '主动重开率'), rate(a.restarts, a.plays)]
    ]
    get('trialRows').replaceChildren(
      ...rows.flatMap(([name, value]) => {
        const term = document.createElement('dt'),
          number = document.createElement('dd')
        term.textContent = name
        number.textContent = value
        return [term, number]
      })
    )
  }
  open(book: Archive, sample: Session) {
    this.panel.hidden = false
    this.panel.scrollTop = 0
    this.stats()
    this.sessions = [...book.runs, sample]
    const choices = book.runs.map(
      r =>
        new Option(
          tr('Pilot ', '飞行员 ') +
            pilotNumber(r.id) +
            '  ·  ' +
            new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
            '  ·  ' +
            changeScore(r.solo + r.relay)
        )
    )
    choices.push(new Option(tr('Demo Pilot · Sample flight', '示范飞行员 · 样例录像')))
    select.replaceChildren(...choices)
    select.selectedIndex = 0
    this.load()
    select.focus({ preventScroll: true })
  }
  private load() {
    this.pause()
    const s = this.sessions[select.selectedIndex]
    this.input = s.input
    this.flight = loom(s)
    this.cursor = 0
    this.restore()
  }
  private restore() {
    this.changed = undefined
    knobs.forEach((k, i) => (k.value = String(this.input.params[names[i]])))
    this.update()
  }
  private update() {
    knobs.forEach(k => (k.nextElementSibling!.textContent = Number(k.value).toFixed(2)))
  }
  private compare() {
    const params = { ...this.input.params }
    knobs.forEach((k, i) => (params[names[i] as keyof Params] = Number(k.value)))
    this.changed = loom({ ...this.sessions[select.selectedIndex], input: { ...this.input, params } })
  }
  advance(seconds: number) {
    if (this.playing) {
      this.subframe += seconds * HZ * parseFloat(get<HTMLSelectElement>('speed').value)
      this.cursor = Math.min(END, this.cursor + Math.floor(this.subframe))
      this.subframe %= 1
      if (this.cursor === END) this.pause()
    }
    scrub.value = String(this.cursor)
    const a = this.flight.frames,
      f = a[this.cursor],
      b = this.changed?.frames
    const end = a[END]
    get('stamp').textContent =
      (this.cursor / HZ).toFixed(3) + tr(' s  ·  Seed ', ' 秒  ·  种子 ') + this.input.seed
    get('tick').textContent = this.cursor + ' / ' + END
    get('telemetry').textContent =
      'x ' +
      f.y.toFixed(4) +
      '   vx ' +
      f.v.toFixed(4) +
      '   ' +
      tr('Landing ', '落点 ') +
      Math.floor(f.reserve * 100) +
      '%'
    let html =
      tr('Original  ', '原录像  ') +
      change(end) +
      '  ·  ' +
      end.knots +
      tr(end.knots === 1 ? ' butterfly' : ' butterflies', ' 只纸蝶')
    if (b) {
      const delta = b[this.cursor].y - f.y
      html +=
        '<br><span>' +
        tr('Adjusted  ', '调整后  ') +
        change(b[END]) +
        '  ·  ' +
        b[END].knots +
        tr(b[END].knots === 1 ? ' butterfly' : ' butterflies', ' 只纸蝶') +
        '<br>Δx ' +
        delta.toFixed(4) +
        '   Δ' +
        tr('landing ', '落点 ') +
        (b[this.cursor].reserve - f.reserve).toFixed(3) +
        '</span>'
    }
    if (get('delta').innerHTML !== html) get('delta').innerHTML = html
  }
}
function changeScore(n: number) {
  return score(n) + tr(' pts', ' 分')
}
