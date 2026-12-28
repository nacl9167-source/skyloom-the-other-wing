// Installed only in the recording context. No game state, view, seed or
// score is changed here. Chrome paints the production site at every sample.
export function filmClock({ fps, seconds, stride = 1, cursor = true }) {
  let frame = -1,
    now = 1000,
    serial = 0
  const callbacks = new Map()
  const animations = new WeakMap()
  const sampleRate = 48000
  let mix = null
  // Align the spectator heartbeat timeout with the same station clock, even
  // if one second of simultaneous PNG readbacks takes many seconds to save.
  const origin = Date.now()
  Date.now = () => origin + Math.round((Math.max(frame, 0) * 1000) / fps)
  performance.now = () => now
  window.requestAnimationFrame = fn => {
    callbacks.set(++serial, fn)
    return serial
  }
  window.cancelAnimationFrame = id => callbacks.delete(id)

  // The app schedules its own nodes, filter envelopes and event notes. Render
  // those same Web Audio calls on the film clock so a long PNG readback can
  // never separate a chime from the frame that triggered it.
  window.AudioContext = class extends OfflineAudioContext {
    constructor() {
      super(1, Math.round(seconds * sampleRate), sampleRate)
      if (mix) throw Error('unexpected second output')
      mix = this
    }
    get currentTime() {
      return Math.max(0, frame / fps)
    }
    get state() {
      return 'running'
    }
  }
  window.finishAudio = async () => {
    if (!mix) throw Error('Missing game audio context')
    const data = (await mix.startRendering()).getChannelData(0)
    const bytes = new Uint8Array(data.buffer)
    for (let i = 0; i < bytes.length; i += 192000) {
      const chunk = bytes.subarray(i, i + 192000)
      await window.receivePCM(chunk.toBase64())
    }
    return data.length
  }

  // Chrome page readbacks do not include the hardware cursor. Show only real
  // pointer events around buttons. The marker never responds to game state.
  let pointer,
    x = 0,
    y = 0,
    lastMove = -1e4,
    pressed = false
  function track(e) {
    if (!pointer) {
      pointer = document.createElement('div')
      pointer.style.cssText =
        'position:fixed;z-index:2147483647;pointer-events:none;border:1.4px solid #fff;border-radius:50%;background:radial-gradient(circle,#fff 0 2px,#2141755e 2.9px,transparent 4px);box-shadow:0 0 0 1px #10274745,0 1px 5px #04245666;left:0;top:0;width:19px;height:19px'
      document.body.append(pointer)
    }
    x = e.clientX
    y = e.clientY
    lastMove = frame
    if (e.type === 'pointerdown') pressed = true
    if (e.type === 'pointerup') pressed = false
  }
  if (cursor)
    for (const name of ['pointermove', 'pointerdown', 'pointerup'])
      document.addEventListener(name, track, { capture: true })
  window.sampleTo = to => {
    while (frame < to) {
      // Only the layout probe skips intermediate paints. The film always
      // advances one frame at a time, including between editorial cuts.
      frame = Math.min(to, frame + stride)
      // Tiny positive slack keeps the two 120 Hz integration ticks aligned
      // after floating-point divisions. Cumulative error stays under 0.1 ms.
      now = 1000 + frame * (1000 / fps + 0.00001)
      const current = [...callbacks.values()]
      callbacks.clear()
      for (const cb of current) cb(now)
      if (pointer) {
        const age = (frame - lastMove) / fps
        pointer.style.transform =
          'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(' + (pressed ? 0.71 : 1) + ')'
        pointer.style.opacity = String(Math.max(0, Math.min(1, (0.68 - age) * 5)))
      }
      for (const a of document.getAnimations()) {
        if (!animations.has(a)) {
          a.pause()
          animations.set(a, frame)
        }
        a.currentTime = ((frame - animations.get(a)) * 1000) / fps
      }
    }
  }
}
