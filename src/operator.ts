import { get } from './ui'

// This is an accidental-activation guard for a public station, not authentication.
export const ops = get<HTMLDialogElement>('ops')
export const lab = get<HTMLDialogElement>('lab')
export function operator(canOpen: () => boolean, inspect: () => void, clear: () => void, pause: () => void) {
  const reset = get('reset')
  let hold = 0,
    unlock = 0,
    suppress = false
  const chord = new Map<number, Element>()
  function open() {
    if (!canOpen()) return
    pause()
    ops.showModal()
  }
  function cancel() {
    window.clearTimeout(hold)
    hold = 0
    reset.classList.remove('holding')
  }
  function begin() {
    if (!ops.open || hold) return
    reset.classList.add('holding')
    hold = window.setTimeout(() => {
      cancel()
      if (ops.open) {
        ops.close()
        clear()
      }
    }, 2000)
  }
  get('closeOps').onclick = () => ops.close()
  get('debugButton').onclick = () => {
    ops.close()
    inspect()
  }
  ops.onclose = cancel
  reset.onpointerdown = e => {
    if (e.button === 0) begin()
  }
  reset.onkeydown = e => {
    if (!e.repeat && ['Space', 'Enter'].includes(e.code)) begin()
  }
  reset.onkeyup = cancel
  for (const event of ['pointerup', 'pointercancel', 'pointerleave', 'blur'])
    reset.addEventListener(event, cancel)
  window.addEventListener('blur', () => {
    cancel()
    chord.clear()
    clearTimeout(unlock)
  })
  document.addEventListener('keydown', e => {
    if (e.repeat || !e.ctrlKey || !e.altKey || e.metaKey || e.shiftKey || !canOpen()) return
    if (e.code === 'KeyO') {
      e.preventDefault()
      open()
    }
    if (e.code === 'KeyD') {
      e.preventDefault()
      inspect()
    }
  })
  // On touch-only kiosks hold both corner buttons together for two seconds.
  document.addEventListener(
    'pointerdown',
    e => {
      if (e.pointerType !== 'touch' || !(e.target instanceof Element)) return
      const btn = e.target.closest('#language,#sound')
      if (!btn) return
      chord.set(e.pointerId, btn)
      if (new Set(chord.values()).size === 2) {
        suppress = true
        clearTimeout(unlock)
        unlock = window.setTimeout(open, 2000)
      }
    },
    true
  )
  const release = (e: PointerEvent) => {
    if (chord.delete(e.pointerId)) {
      clearTimeout(unlock)
      if (!chord.size)
        setTimeout(() => {
          if (!chord.size) suppress = false
        }, 180)
    }
  }
  document.addEventListener('pointerup', release, true)
  document.addEventListener('pointercancel', release, true)
  document.addEventListener(
    'click',
    e => {
      if (suppress && e.target instanceof Element && e.target.closest('#language,#sound')) {
        e.stopImmediatePropagation()
        e.preventDefault()
      }
    },
    true
  )
}
