import './style.css'
import './relay.css'
import { board, projecting, projectBoard, showBoard } from './board'
import { HZ, END, initial, type Frame, type Session } from './physics'
import {
  advance,
  fixedCadence,
  demoWing,
  loom,
  pilot,
  tape,
  WING_VERSION,
  type Loom,
  type WingFrame
} from './stitch'
import { handoffCopy } from './handoff-copy'
import { drawLoom, handoffScene } from './wing-scene'
import { guidance } from './guidance'
import {
  SLOT,
  handoff,
  pilotNumber,
  read,
  restore,
  saveFlight,
  score,
  write,
  resetDay,
  pair,
  currentBoard,
  type RecordData
} from './archive'
import { invitation } from './flight'
import { sky, decoded, software } from './sky'
import { exportPoster, poster } from './poster'
import { Air } from './sound'
import { Inspector } from './inspector'
import { Trials } from './trials'
import { get, icon, tr, translate, zh } from './ui'
import { Controls, canIdle, IDLE_MS, type Mode } from './booth'
import { openFeed, stateForWall, type EventKind } from './events'
import { ops, lab, operator } from './operator'
import { scan, showResult } from './results'
import { decodeChallenge } from './ticket'

let mode: Mode = 'home',
  before: Mode = 'home'
const view = get<HTMLCanvasElement>('view')
// Keep the DOM element as the input surface. The CPU-backed offscreen buffer
// presents a complete frame to that same element without lowering its resolution.
const surface = software && view.transferControlToOffscreen ? view.transferControlToOffscreen() : view
const c = surface.getContext('2d', { alpha: false, willReadFrequently: software })!
const print = get<HTMLCanvasElement>('print'),
  paper = print.getContext('2d', { alpha: false, willReadFrequently: software })!
document.body.classList.toggle('software', software)
const book = restore(read(SLOT))
const audio = new Air(),
  trials = new Trials(),
  inspector = new Inspector(trials)
const controls = new Controls(false)
const publish = projecting ? () => {} : openFeed()
const sample: Session = { input: pilot(0.26), prior: demoWing(), demo: true }
const incoming = () => handoff(book, demoWing)
let challenge = location.hash.startsWith('#relay=') ? decodeChallenge(location.hash.slice(7)) : undefined
if (challenge?.prior.version !== WING_VERSION) challenge = undefined
let session: Session, live: Loom, record: RecordData
let w = 0,
  h = 0,
  portrait = false
let elapsed = 0,
  accum = 0,
  free = 0,
  last = performance.now(),
  lastInput = last
let autoTick = 0,
  posterUpdate = -1,
  homeWind = loom({ ...sample, prior: challenge?.prior ?? incoming().prior }, false).ghost
let mask = 0,
  hits = 0,
  lastFeed = 0,
  retrying = false,
  priorBest = false
let exportUntil = 0,
  toastEnd = 0
const exportButton = get<HTMLButtonElement>('export')
const exportLabel = exportButton.querySelector('span')!
const mark = () => {
  lastInput = performance.now()
}
const paused = () => board.open || ops.open || scan.open || lab.open
const active = () => mode === 'play' && !paused() && !document.hidden
function wall(kind: EventKind, frame?: Frame) {
  lastFeed = free
  const current = frame ?? live?.frames.at(-1) ?? initial()
  const i = Math.min(8, current.gates - (kind === 'gate' ? 1 : 0))
  publish(
    stateForWall(
      kind,
      mode === 'result' ? record.id : book.serial + 1,
      session?.partner ?? book.serial,
      session?.demo ?? !book.serial,
      current,
      mask,
      hits,
      priorBest,
      live?.patterns[i]?.broken
    )
  )
}
const notify = (msg: string) => {
  get('toast').textContent = msg
  get('toast').hidden = false
  toastEnd = performance.now() + 3200
}
function persist() {
  if (!write(SLOT, JSON.stringify(book)))
    notify(tr('Storage unavailable. This tab only.', '无法保存，仅本页有效'))
}
function resize() {
  const mobile = matchMedia('(max-width:740px),(max-aspect-ratio:86/100)').matches
  w = innerWidth
  h = innerHeight
  if (mode === 'inspect') {
    if (mobile) h = inspector.panel.offsetTop
    else w = inspector.panel.offsetLeft
  }
  portrait = innerWidth / innerHeight <= 0.86
  const ratio = Math.min(2, devicePixelRatio, Math.sqrt(3200000 / (w * h)))
  if (surface.width !== Math.round(w * ratio)) surface.width = Math.round(w * ratio)
  if (surface.height !== Math.round(h * ratio)) surface.height = Math.round(h * ratio)
  view.style.width = w + 'px'
  view.style.height = h + 'px'
  c.setTransform(surface.width / w, 0, 0, surface.height / h, 0, 0)
  if (print.width !== (portrait ? 1140 : 1680)) {
    print.width = portrait ? 1140 : 1680
    print.height = portrait ? 1500 : 1064
  }
  posterUpdate = -1
}
function stage(next: Mode) {
  const changed = mode === 'inspect' || next === 'inspect'
  mode = next
  document.body.dataset.mode = mode
  if (mode === 'play' || mode === 'handoff') view.dataset.tick = String(live.frames.length - 1)
  elapsed = 0
  if (changed) resize()
  header()
}

function header() {
  const source = mode === 'home' ? (challenge ?? { demo: book.serial === 0, partner: book.serial }) : session
  const id = source?.partner ?? book.serial
  get('pilot').textContent = source?.demo
    ? tr('Demo Pilot', '示范飞行员')
    : tr('Pilot ', '飞行员 ') + pilotNumber(id)
  get('duration').textContent =
    mode === 'result'
      ? tr('Left wing passed on', '你的金线已交给下一棒')
      : tr('Take turns · 36s each', '轮流玩 · 每人 36 秒')
  if (mode === 'result') showResult(book, record)
  const restart = get('restart')
  restart.title = tr('Restart this wing (R)', '重开本局 (R)')
  restart.setAttribute('aria-label', restart.title)
  if (mode === 'handoff') {
    get('partners').textContent = pair(
      { demo: session.demo, partner: id, id: book.serial + 1 },
      tr('DEMO', '示范')
    )
    const priorRun = retrying
      ? book.runs.find(r => !r.practice && r.partner === id && r.demo === session.demo)
      : book.runs.find(r => !r.practice && r.id === id)
    const copy = handoffCopy(live.patterns, retrying, priorRun?.relay ?? 0, zh)
    get('handoffTag').textContent = copy.tag
    get('handoffRule').textContent = copy.rule
    const action = get('handoffAction')
    action.textContent = copy.action
    action.dataset.state = copy.state
  }
  if (challenge)
    get('pitch').textContent =
      tr('Beat ', '挑战 ') +
      pilotNumber(challenge.pilot) +
      tr(' on the same wing · ', ' 的同一左翼 · ') +
      score(challenge.relay || challenge.solo) +
      (challenge.relay ? tr(' relay pts', ' 接力分') : tr(' solo pts', ' 金星分'))
  else
    get('pitch').textContent = tr(
      'Match the blue wing to make a butterfly.',
      '照着上一棒的蓝翼，画出金翼合成纸蝶。'
    )
  const sound = get('sound')
  sound.setAttribute('aria-label', audio.muted ? tr('Unmute', '开启声音') : tr('Mute', '静音'))
  sound.setAttribute('aria-pressed', String(audio.muted))
  icon(sound.firstElementChild!, audio.muted ? 'mute' : 'sound')
  posterUpdate = -1
}
function setText(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value
}

function crossing(f: WingFrame) {
  const i = f.gates - 1
  const s = live.stitches[i]
  trials.stitch(s, live.patterns[i].broken)
  mask = f.joined
  if (s.solo || s.relay) hits |= 1 << i
  if (i === 8)
    priorBest =
      !fixedCadence(session.input) && f.relay > (currentBoard(book, Date.now(), 'relay')[0]?.relay ?? 0)
  wall('gate', f)
}
function hud(idx: number) {
  guidance(
    live,
    idx,
    { id: book.serial + 1, partner: session.partner ?? 0, demo: session.demo },
    controls.held
  )
}
function prepare(retry = false) {
  const source = retry ? session : (challenge ?? incoming())
  retrying = retry
  session = {
    prior: source.prior,
    partner: source.partner,
    priorKnots: source.priorKnots,
    demo: source.demo,
    input: tape()
  }
  live = loom(session, false)
  controls.clear()
  mask = hits = 0
  priorBest = false
  accum = autoTick = 0
  last = performance.now()
}
function launch(auto = false) {
  mark()
  if (mode !== 'handoff' || auto) prepare()
  accum = 0
  last = performance.now()
  if (auto) {
    session.input = pilot(0.21)
    live = loom(session)
    wall('idle')
  }
  stage(auto ? 'auto' : 'play')
  hud(0)
  if (!auto) {
    trials.begin(retrying)
    audio.start()
    wall('flight', live.frames[0])
  }
}
function finish() {
  trials.finish(live.frames[END])
  record = saveFlight(book, session, live.frames[END], Date.now(), mask)
  persist()
  challenge = undefined
  if (location.hash.startsWith('#relay=')) history.replaceState(null, '', location.pathname + location.search)
  homeWind = Float64Array.from(live.frames, f => f.y)
  controls.clear()
  priorBest = currentBoard(book, record.time, 'relay')[0]?.id === record.id
  audio.land(record.knots, priorBest || currentBoard(book, record.time)[0]?.id === record.id)
  exportUntil = 0
  setText(exportLabel, tr('Save PNG', '保存高清 PNG'))
  stage('result')
  wall('finish')
  mark()
}

function hold(key: string) {
  mark()
  if (paused() || mode === 'inspect' || mode === 'result') return
  if (mode !== 'play') launch()
  if (controls.press(key)) audio.rustle()
}
function release(key: string) {
  if (!controls.held) return
  controls.release(key)
  mark()
}
function drop() {
  controls.cancelPresses()
  audio.glide()
}
function inspect() {
  mark()
  if (board.open) return
  if (mode === 'inspect') {
    inspector.panel.hidden = true
    audio.glide()
    if (before === 'play') audio.seek(live, live.frames.length - 1)
    stage(before)
    last = performance.now()
    if (before === 'play') hud(live.frames.length - 1)
    return
  }
  drop()
  before = mode
  inspector.open(book, sample)
  stage('inspect')
}
function pointer(e: PointerEvent) {
  if (e.button !== 0 || !(e.target instanceof Element)) return
  if (e.target !== view && !e.target.closest('#fly,#launch')) return
  if (mode === 'result' || mode === 'inspect' || paused()) return
  e.preventDefault()
  view.setPointerCapture(e.pointerId)
  hold('p' + e.pointerId)
}
document.addEventListener('pointerdown', pointer)
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
  document.addEventListener(type, e => release('p' + (e as PointerEvent).pointerId))
document.addEventListener('keydown', e => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
  mark()
  if (paused()) return
  if (e.key === 'Escape' && mode === 'inspect') {
    e.preventDefault()
    inspect()
    return
  }
  if (mode === 'inspect') return
  if (e.code === 'KeyR' && (mode === 'result' || mode === 'play')) {
    e.preventDefault()
    get('retry').click()
    return
  }
  if (
    e.code === 'Space' ||
    e.code === 'ArrowUp' ||
    (e.code === 'Enter' && (e.target === get('fly') || e.target === get('launch')))
  ) {
    if (
      e.target instanceof HTMLButtonElement &&
      e.target !== get('fly') &&
      e.target !== get('launch') &&
      e.code === 'Space' &&
      e.target.matches(':focus-visible')
    )
      return
    e.preventDefault()
    if (mode === 'result') get('next').click()
    else hold(e.code)
  }
})
document.addEventListener('keyup', e => release(e.code))
document.addEventListener('pointerdown', mark)
document.addEventListener('pointermove', mark)
document.addEventListener('input', mark)
window.addEventListener('resize', resize)
window.addEventListener('blur', drop)
document.addEventListener('visibilitychange', () => {
  drop()
  last = performance.now()
  mark()
})
get('sound').onclick = () => {
  audio.toggle()
  header()
  get('sound').blur()
}
get('language').onclick = () => {
  translate(true)
  header()
  get('language').blur()
}

get('closeDebug').onclick = inspect
get('boardButton').onclick = () => showBoard(book)
get('closeBoard').onclick = () => board.close()
board.onclose = () => {
  mark()
  get('boardButton').blur()
}
if (!projecting)
  operator(
    () => !paused() && mode !== 'inspect',
    inspect,
    () => {
      resetDay(book)
      persist()
      priorBest = false
      if (mode === 'result') showResult(book, record)
      notify(tr('Daily boards cleared. Replays kept.', '今日双榜已清空，录像已保留。'))
    },
    drop
  )
exportButton.onclick = async () => {
  mark()
  const id = record.id
  exportButton.disabled = true
  setText(exportLabel, tr('Exporting…', '正在导出…'))
  try {
    const ok = await exportPoster(record, live, zh, portrait)
    if (id === record.id) {
      exportUntil = free + 2.4
      setText(exportLabel, ok ? tr('PNG exported', '已导出 PNG') : tr('Try again', '请重试'))
    }
  } finally {
    exportButton.disabled = false
  }
}
get('play').addEventListener('click', () => {
  if (inspector.playing) {
    audio.start()
    audio.seek(inspector.flight, inspector.cursor)
  } else audio.glide()
})
let replaySound = false

function handOver(retry: boolean) {
  mark()
  drop()
  prepare(retry)
  stage('handoff')
  wall('wait', live.frames[0])
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}
get('next').onclick = () => handOver(false)
get('restart').onclick = get('retry').onclick = () => handOver(true)
function animate(now: number) {
  const dt = Math.max(0, Math.min(0.25, (now - last) / 1000))
  last = now
  if (document.hidden) return
  elapsed += dt
  free += dt
  if (!get('toast').hidden && now > toastEnd) get('toast').hidden = true
  if (
    mode !== 'play' &&
    (paused() || canIdle(mode, controls.held, inspector.playing)) &&
    now - lastInput >= (mode === 'result' || mode === 'handoff' ? 60000 : IDLE_MS)
  ) {
    for (const d of [board, lab, ops, scan]) if (d.open) d.close()
    inspector.panel.hidden = true
    drop()
    launch(true)
  }
  if (free - lastFeed >= 1) {
    if (mode === 'play') wall('flight')
    if (mode === 'result') wall(elapsed < 6 ? 'finish' : 'idle')
    if (mode === 'handoff') wall('wait', live.frames[0])
  }
  if (mode === 'home') invitation(c, w, h, free, homeWind)
  else if (mode === 'handoff') {
    handoffScene(c, w, h, free, live, elapsed, retrying)
    view.dataset.tick = '0'
  } else if (mode === 'inspect') {
    const prev = inspector.cursor
    inspector.advance(lab.open ? 0 : dt)
    if (inspector.playing) {
      // Sound follows the recorded baseline, never the counterfactual.
      mark()
      const frames = inspector.flight.frames
      for (let i = prev + 1; i <= inspector.cursor; i++) {
        audio.step(inspector.flight, frames[i], frames[i - 1])
      }
      audio.glide(frames[inspector.cursor])
    } else if (replaySound) audio.glide()
    replaySound = inspector.playing
    drawLoom(c, w, h, inspector.flight, inspector.cursor, inspector.changed)
    view.dataset.tick = String(inspector.cursor)
  } else if (mode === 'result') {
    if (exportUntil > 0 && free > exportUntil) {
      exportUntil = 0
      setText(exportLabel, tr('Save PNG', '保存高清 PNG'))
    }
    if (posterUpdate < 0 || free - posterUpdate >= 1 / 24) {
      sky(c, w, h, free, 36)
      poster(paper, record, live, free, zh, portrait)
      posterUpdate = free
    }
  } else {
    accum += dt * HZ
    const n = Math.floor(accum)
    accum -= n
    let idx = live.frames.length - 1
    if (mode === 'auto') idx = autoTick = Math.min(END, autoTick + n)
    else if (active()) {
      for (let j = 0; j < n && idx < END; j++) {
        const a = live.frames[idx]
        const f = advance(live, controls.apply(a.tick, session.input.edges))
        audio.step(live, f, a)
        if (f.gates > a.gates) crossing(f)
        else if (f.tick === live.patterns[f.gates]?.start) wall('flight', f)
        idx++
      }
      audio.glide(live.frames[idx])
    }
    view.dataset.tick = String(idx)
    hud(idx)
    drawLoom(c, w, h, live, idx)
    if (idx === END) {
      if (mode === 'play') finish()
      else {
        stage('home')
        mark()
      }
    }
  }
}
function loop(now: number) {
  animate(now)
  requestAnimationFrame(loop)
}
translate()
header()
if (projecting) projectBoard()
else wall('idle', initial())
resize()
void decoded
  .catch(() => {})
  .then(() => {
    if (projecting) {
      const background = () => sky(c, w, h, 0, 0)
      background()
      window.addEventListener('resize', background)
      document.body.dataset.ready = 'true'
      return
    }
    if (mode === 'home') invitation(c, w, h, free, homeWind)
    document.body.dataset.ready = 'true'
    requestAnimationFrame(loop)
  })
