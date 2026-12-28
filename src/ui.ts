import { read, write } from './archive'

export const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export let zh = read('skyloom.lang') === 'zh'
export const tr = (en: string, cn: string) => (zh ? cn : en)
const icons = {
  wing: '<path fill="currentColor" stroke="none" d="M1 6 23 3 7 12zm7 7L23 3l-6 19-6-6-5 4z"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  cup: '<path d="M6 4h12v5a6 6 0 0 1-12 0zM6 6H2q0 7 5 6m11-6h4q0 7-5 6M12 15v5m-5 1h10"/>',
  wind: '<path d="M2 9h12a3 3 0 1 0-3-3M1 13h18a2.7 2.7 0 1 0-2-4M4 17h9a2.3 2.3 0 1 1-2 3"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  arrow: '<path d="M3 12h17m-6-6 6 6-6 6"/>',
  replay:
    '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/><path fill="currentColor" stroke="none" d="M10 8v9l7-4.5z"/>',
  play: '<path d="M7 4v16l12-8z"/>',
  pause: '<path d="M8 5v14m8-14v14"/>',
  step: '<path d="M6 5v14l10-7zM19 5v14"/>',
  back: '<path d="M18 5v14L8 12zM5 5v14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>'
}
export function icon(target: Element, name: string) {
  target.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icons[name as keyof typeof icons] +
    '</svg>'
}
document.querySelectorAll<HTMLElement>('[data-icon]').forEach(el => icon(el, el.dataset.icon!))
export function syncLanguage() {
  zh = read('skyloom.lang') === 'zh'
  translate()
}
export function translate(toggle = false) {
  if (toggle) {
    zh = !zh
    write('skyloom.lang', zh ? 'zh' : 'en')
  }
  document.documentElement.lang = tr('en', 'zh-CN')
  document.querySelectorAll<HTMLElement>('[data-zh]').forEach(el => {
    el.dataset.en ??= el.textContent!
    el.textContent = zh ? el.dataset.zh! : el.dataset.en
  })
  const controls: Record<string, [string, string]> = {
    view: ['Sky flight', '飞行画面'],
    progress: ['Stitches', '合蝶进度'],
    closeOps: ['Close booth controls', '关闭展台运营'],
    closeScan: ['Close QR code', '关闭二维码'],
    closeLab: ['Close regression report', '关闭回归报告'],
    print: ['Sky Loom Poster', '天空织物海报'],
    closeBoard: ['Close daily board', '关闭今日排行'],
    closeDebug: ['Close inspector', '关闭调试器'],
    recording: ['Recording', '选择飞行录像'],
    scrub: ['Frame', '回放帧'],
    back: ['Previous frame', '上一帧'],
    play: ['Play or pause', '播放或暂停'],
    step: ['Next frame', '下一帧'],
    speed: ['Playback rate', '回放倍速']
  }
  for (const [id, [en, cn]] of Object.entries(controls)) {
    get(id).setAttribute('aria-label', tr(en, cn))
    if (id === 'back' || id === 'play' || id === 'step') get(id).title = tr(en, cn)
  }
  document.title = tr('SKYLOOM · The Other Wing', 'SKYLOOM · 另一只翅膀')
}
