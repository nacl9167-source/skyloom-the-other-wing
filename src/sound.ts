import { BLUE, type Loom, type WingFrame, type Stitch } from './stitch'
import { HZ } from './physics'
import { releaseCue } from './wing-cue'
import { read, write } from './archive'

const notes = [293.665, 369.994, 440, 493.883, 554.365, 587.33, 739.989, 880, 1108.73]
const level = 0.8
const eighth = HZ / 4
const motif = [0, 2, 3, 2, 1, 3, 2, 0]
// D add9, B minor 7, G 6/9 and A sus2. Each row is voiced from
// low to high. In the finale the answering hand moves up a fifth.
const chords = [
  [146.832, 220, 293.665, 369.994],
  [123.471, 184.997, 293.665, 369.994],
  [97.999, 146.832, 246.942, 329.628],
  [110, 164.814, 246.942, 329.628]
]
type Voice = 'pluck' | 'chime' | 'pulse' | 'chord'
type Tone = { voice: Voice; hz: number; gain: number; length: number; attack: number }

// Score directly from the same tick as the fold. No background timer and
// no backlog of old notes to replay after a seek, mute or tab suspension.
export function accompaniment(tick: number, stitch: number, streak: number): Tone[] {
  if (tick < 1 || (tick - 1) % eighth !== 0 || stitch >= 9) return []
  const beat = (tick - 1) / eighth
  const slot = beat % 8
  const distant = stitch >= 2,
    finale = stitch >= 6
  const lift = Math.min(1, streak / 6)
  const chord = chords[Math.floor(beat / 8) % 4]
  const tones: Tone[] = []
  if (slot % 2 === 0 || (distant && (slot === 3 || (finale && slot === 7)))) {
    const hz = chord[motif[(slot + Math.floor(beat / 8)) % 8]] * (finale ? 3 : 2)
    tones.push({
      voice: 'pluck',
      hz,
      gain: (0.036 + 0.012 * lift) * (slot % 2 ? 0.58 : 1),
      length: 1.08,
      attack: 0.009
    })
    if (slot === 0 || (slot === 6 && streak >= 2))
      tones.push({ voice: 'chime', hz: hz * 2, gain: 0.012 + lift * 0.009, length: 1.68, attack: 0.021 })
  }
  if (distant && (slot % 2 === 0 || (finale && slot === 5))) {
    tones.push({
      voice: 'pulse',
      hz: chord[slot === 4 ? 1 : 0] / 2,
      gain: (slot % 4 === 0 ? 0.057 : 0.034) * (1 + 0.31 * lift),
      length: 0.39,
      attack: 0.013
    })
  }
  if (slot === 0 && (finale || streak >= 3)) {
    for (const pitch of finale ? [0, 1, 2] : [0, 2])
      tones.push({
        voice: 'chord',
        hz: chord[pitch] * (finale ? 1.5 : 1),
        gain: 0.015 + 0.009 * lift,
        length: 2.7,
        attack: 0.32
      })
  }
  return tones
}

// Linear at normal playing levels. Only abnormal overlaps such as repeated
// restart sounds reach the soft knee. Leave headroom for reconstruction.
function headroom() {
  return Float32Array.from({ length: 4097 }, (_, i) => {
    const x = i / 2048 - 1
    return Math.abs(x) <= 0.6 ? x : Math.sign(x) * (0.6 + 0.18 * Math.tanh((Math.abs(x) - 0.6) / 0.18))
  })
}
export class Air {
  muted = read('skyloom.muted') === '1'
  private ctx?: AudioContext
  private master!: GainNode
  private music!: GainNode
  private breeze!: GainNode
  private filter!: BiquadFilterNode
  private hum!: OscillatorNode
  private breath!: GainNode
  private paper!: AudioBuffer
  private layers: GainNode[] = []
  private chimeGate = -1
  private lastRustle = 0
  start() {
    if (this.muted || !window.AudioContext) return
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext())
      this.master = c.createGain()
      this.master.gain.value = level
      const safety = c.createWaveShaper()
      safety.curve = headroom()
      this.master.connect(safety).connect(c.destination)
      this.music = c.createGain()
      this.music.connect(this.master)
      this.paper = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
      const data = this.paper.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      this.filter = c.createBiquadFilter()
      this.filter.type = 'lowpass'
      this.breeze = c.createGain()
      this.breeze.gain.value = 0
      const air = c.createBufferSource()
      air.buffer = this.paper
      air.loop = true
      air.connect(this.filter).connect(this.breeze).connect(this.master)
      air.start()
      this.hum = c.createOscillator()
      this.breath = c.createGain()
      this.breath.gain.value = 0
      this.hum.connect(this.breath).connect(this.master)
      this.hum.start()
      this.layers = notes.map(hz => {
        const osc = c.createOscillator(),
          gain = c.createGain()
        osc.frequency.value = hz / 2
        gain.gain.value = 0
        osc.connect(gain).connect(this.master)
        osc.start()
        return gain
      })
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
  }
  toggle() {
    this.muted = !this.muted
    this.start()
    if (this.ctx) {
      const now = this.ctx.currentTime
      const volume = this.master.gain
      const target = this.muted ? 0 : level
      // Each fade starts at the click, including in a pre-scheduled replay.
      // The final value holds digital silence until the next click.
      volume.cancelScheduledValues(now)
      volume.setTargetAtTime(target, now, this.muted ? 0.0015 : 0.003)
      volume.setValueAtTime(target, now + (this.muted ? 0.012 : 0.025))
    }
    write('skyloom.muted', this.muted ? '1' : '0')
  }
  private ping(
    hz: number,
    delay: number,
    loud: number,
    length: number,
    attack = 0.018,
    endHz = hz,
    bus = this.master
  ) {
    const c = this.ctx
    if (!c || this.muted) return
    const osc = c.createOscillator(),
      gain = c.createGain(),
      t = c.currentTime + delay
    osc.frequency.setValueAtTime(hz, t)
    if (endHz !== hz) osc.frequency.exponentialRampToValueAtTime(endHz, t + length)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(loud, t + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length - 0.004)
    gain.gain.linearRampToValueAtTime(0, t + length)
    osc.connect(gain).connect(bus)
    osc.start(t)
    osc.stop(t + length)
  }
  rustle() {
    const c = this.ctx
    if (!c || this.muted || c.currentTime - this.lastRustle < 0.105) return
    this.lastRustle = c.currentTime
    this.paperSound(0, 0.07, 0.1, 3200, 800)
  }
  private paperSound(delay: number, gain: number, length: number, start: number, end: number) {
    const c = this.ctx
    if (!c || this.muted) return
    const t = c.currentTime + delay,
      s = c.createBufferSource(),
      g = c.createGain(),
      b = c.createBiquadFilter()
    s.buffer = this.paper
    b.type = 'bandpass'
    b.frequency.setValueAtTime(start, t)
    b.frequency.exponentialRampToValueAtTime(end, t + length)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + 0.001)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length - 0.002)
    g.gain.linearRampToValueAtTime(0, t + length)
    s.connect(b).connect(g).connect(this.master)
    s.start(t, Math.random())
    s.stop(t + length)
  }
  // Consume ticks, not paints. A low frame rate must not swallow a note.
  step(l: Loom, f: WingFrame, prev: WingFrame) {
    if (!this.ctx || this.muted) return
    if ((f.tick - 1) % eighth === 0 && f.tick > l.patterns[f.gates]?.start) {
      for (const { voice, hz, gain, length, attack } of accompaniment(f.tick, f.gates, f.streak)) {
        this.ping(hz, 0, gain, length, attack, hz, this.music)
        if (voice === 'pluck' || voice === 'chime') {
          const overtone = hz * (voice === 'pluck' ? 2.003 : 2.67)
          this.ping(overtone, 0.006, gain * 0.23, 0.34, 0.006, overtone, this.music)
        }
        // A quiet harmonic keeps the low pulse audible on small speakers.
        if (voice === 'pulse') this.ping(hz * 3, 0, gain * 0.19, 0.23, attack, hz * 3, this.music)
      }
    }
    if (this.chimeGate !== f.gates && releaseCue(l.patterns[f.gates], f)) {
      this.ping(739.989, 0, 0.106, 0.58)
      this.ping(1108.73, 0.092, 0.082, 0.94)
      this.chimeGate = f.gates
    }
    if (f.release === prev.tick && prev.ready) this.paperSound(0, 0.14, 0.085, 1600, 4900)
    const caught = f.caught & ~prev.caught
    if (caught & BLUE) {
      this.ping(1174.66, 0, 0.12, 0.39, 0.004)
      this.ping(1760, 0.04, 0.08, 0.58)
    }
    if (caught & (BLUE - 1)) {
      let n = 0
      for (let mask = prev.caught & (BLUE - 1); mask; mask &= mask - 1) n++
      const hz = [880, 987.77, 1174.66, 1318.51, 1567.98][n]
      this.ping(hz, 0, 0.16, 0.46, 0.003)
      this.ping(hz * 2.01, 0, 0.055, 0.17, 0.002)
    }
    if (f.snap === f.tick || f.early === f.tick) {
      this.paperSound(0, 0.31, 0.075, 6300, 1200)
      this.ping(f.snap === f.tick ? 932 : 659, 0, 0.16, 0.115, 0.003, 145)
    }
    if (f.gates > prev.gates) this.pass(l.stitches[f.gates - 1], f.streak)
  }
  private pass(s: Stitch, streak: number) {
    const { i, rescue } = s
    const kind = s.relay ? 'relay' : s.solo ? 'core' : 'miss'
    if (!this.ctx || this.muted) return
    const hz = notes[i]
    if (kind === 'miss') {
      if (s.closed) this.ping(987.77, 0, 0.107, 0.14)
      this.ping(319, 0.004, 0.14, 0.19)
      this.ping(202, 0.083, 0.11, 0.35)
      this.ping(119, 0.155, 0.09, 0.6)
      for (const l of this.layers) l.gain.setTargetAtTime(0, this.ctx.currentTime, 0.065)
      return
    }
    this.paperSound(0, 0.3, 0.072, 4500, 930)
    this.paperSound(0.047, 0.17, 0.13, 2300, 5500)
    this.ping(hz, 0, 0.155, 1.05)
    if (rescue) {
      this.ping(hz * 1.25, 0.19, 0.105, 0.7)
      this.ping(hz * 2, 0.29, 0.112, 1.25)
    }
    if (kind === 'core') {
      this.ping(hz * 2, 0.04, 0.115, 0.78)
      this.ping(hz * 3, 0.113, 0.062, 1)
    }
    if (kind === 'relay') {
      if (s.perfect) {
        this.ping(1318.51, 0.055, 0.085, 0.88, 0.004)
        this.ping(1760, 0.117, 0.064, 1.1, 0.006)
        this.ping(2349.32, 0.18, 0.032, 1.35, 0.006)
      }
      this.ping(hz * 1.5, 0.065, 0.128, 1.38)
      this.ping(hz * 2, 0.143, 0.077, 1.85)
      this.ping(hz * 0.5, 0, 0.115, 0.73)
      if (streak > 2) this.ping(hz * 2.5, 0.218, 0.051, 0.74)
      this.layers[i].gain.setTargetAtTime(0.022, this.ctx.currentTime, 0.29)
      if (i === 8) {
        for (const [j, n] of [293.665, 440, 587.33, 880, 1174.66, 1760].entries())
          this.ping(n, 0.13 + j * 0.068, 0.107 - j * 0.007, 1.5 + j * 0.18)
      }
    }
  }
  // Restore the chord at a seek point without replaying old transients.
  seek(l: Loom, tick: number) {
    const { frames, stitches: gates } = l
    const f = frames[tick]
    this.chimeGate = releaseCue(l.patterns[f.gates], f) ? f.gates : -1
    if (!this.ctx) return
    const t = this.ctx.currentTime
    gates.forEach((g, i) => {
      const tied = g.tick <= tick && frames[g.tick].knots > frames[g.tick - 1].knots
      this.layers[i].gain.setTargetAtTime(tied ? 0.022 : 0, t, 0.085)
    })
  }
  land(knots: number, best: boolean) {
    this.glide()
    if (best) {
      this.ping(880, 0.44, 0.08, 0.65)
      this.ping(1318.51, 0.56, 0.085, 1.15)
    }
    if (!knots) return
    // Release the woven chord as the poster comes into view.
    for (const [j, i] of [0, 2, 5, 6].entries())
      this.ping(notes[i], 0.11 + j * 0.145, 0.084 - j * 0.011, 2.85)
  }
  glide(f?: WingFrame) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime,
      speed = f ? Math.min(1, Math.abs(f.v) * 0.63) : 0
    // Leave a pocket for the release, two paper strikes and snap cue.
    const duck = f && (f.ready || f.snap >= 0 || f.early >= 0 || f.release >= 0)
    this.music.gain.setTargetAtTime(!f ? 0 : duck ? 0.44 : 1, t, duck ? 0.03 : 0.085)
    this.filter.frequency.setTargetAtTime(360 + speed * 1540, t, 0.08)
    this.breeze.gain.setTargetAtTime(f ? 0.17 + 0.19 * speed : 0, t, 0.1)
    const pulling = f && f.origin >= 0 && f.release < 0 && f.snap < 0 && f.v > 0
    const tension = pulling ? f.charge : 0
    this.hum.frequency.setTargetAtTime(165 * 2 ** (tension * 1.95), t, 0.035)
    this.breath.gain.setTargetAtTime(pulling ? 0.022 + tension * 0.06 : 0, t, 0.032)
    if (!f) this.chimeGate = -1
    if (!f) for (const l of this.layers) l.gain.setTargetAtTime(0, t, 0.23)
  }
}
