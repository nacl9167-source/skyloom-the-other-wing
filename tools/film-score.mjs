import { at, cutList, seconds, fps, sourceSeconds } from './film-plan.mjs'
import assert from 'node:assert/strict'
import { HZ } from '../src/physics.ts'
import { models } from './wing-runs.mjs'
// Original, film-only pulse. The sound effects on top are the actual game
// envelopes from OfflineAudioContext. Never send media to an online service.
export const rate = 48000
export function soundtrack(source) {
  const input = new Float32Array(source.buffer, source.byteOffset, source.byteLength / 4)
  assert.equal(input.length, rate * sourceSeconds)
  const audio = new Float32Array(seconds * rate)
  const n = rate / fps
  // Keep real cues forward without the continuous wind masking the score on
  // small playback speakers. Automation follows the actual ready and gate ticks.
  const bed = 0.35
  const envelope = new Float32Array(sourceSeconds * fps + 1).fill(bed)
  function accent(time, sustain, peak) {
    const center = time * fps
    for (
      let i = Math.max(0, Math.floor(center - 6));
      i <= Math.min(envelope.length - 1, center + fps * (sustain + 0.29));
      i++
    ) {
      const distance = (i - center) / fps
      const strength = Math.min(1, 1 + distance / 0.1, 1 + (sustain - distance) / 0.29)
      const curve = Math.max(0, strength)
      envelope[i] = Math.max(envelope[i], bed + (peak - bed) * curve * curve * (3 - 2 * curve))
    }
  }
  for (const [i, begin] of at.starts.entries()) {
    const run = models[i]
    for (const s of run.stitches) accent(begin + s.tick / HZ, 0.44, s.clutch ? 0.66 : 0.58)
    for (const f of run.frames)
      if (f.ready && !run.frames[f.tick - 1].ready) accent(begin + f.tick / HZ, 0.21, 0.5)
    accent(begin + 36, 0.89, 0.51)
  }
  for (const cut of cutList) {
    const head = cut.start * n,
      length = cut.length * n
    for (let i = 0; i < length; i++) {
      const fade = Math.min(1, i / 480, (length - 1 - i) / 480)
      const pos = cut.source + i / n
      const k = Math.floor(pos)
      const gain = envelope[k] + (envelope[k + 1] - envelope[k]) * (pos - k)
      audio[head + i] = input[cut.source * n + i] * gain * fade
    }
  }
  const sides = new Float32Array(audio.length)
  const step = 0.5,
    turn = 2 * Math.PI
  function note(t, d, hz, level, attack = 0.018, fall = 4, percussion = false, pan = 0) {
    const start = Math.round(t * rate)
    const count = Math.min(audio.length - start, Math.round(d * rate))
    for (let i = 0; i < count; i++) {
      const s = i / rate
      const env = Math.min(1, s / attack) * Math.exp((-fall * s) / d) * Math.min(1, (count - i) / 720)
      const a = turn * (hz * s + (percussion ? 2.35 * (1 - Math.exp(-s * 46)) : 0))
      const voice = level * env * (Math.sin(a) + 0.17 * Math.sin(2 * a) + 0.089 * Math.sin(3 * a))
      audio[start + i] += voice
      sides[start + i] += voice * pan
    }
  }
  for (let beat = 0; beat < seconds / step; beat++) {
    const t = beat * step,
      bar = Math.floor(beat / 4) % 4
    const root = [73.416, 61.735, 97.999, 55][bar]
    const top = [
      [293.665, 440, 554.365, 739.989],
      [246.942, 369.994, 587.33, 739.989],
      [293.665, 391.995, 493.883, 739.989],
      [220, 329.628, 440, 554.365]
    ][bar]
    const racing = t < 3.5 || (t >= 10.5 && t < 21) || (t >= 25.5 && t < 56.5)
    const stress = (t >= 28.5 && t < 33.5) || (t >= 47 && t < 54.5)
    // During a flight the in-game plucks and pulses lead. Thin the
    // underscore at the tear and leave the rising last phrase exposed.
    const inFlight = t < 3.5 || (t >= 10.5 && t < 22.5) || (t >= 25.5 && t < 56.5)
    const vol = (stress ? 0.95 : inFlight ? 0.76 : 0.83) * (t >= 21 && t < 22.5 ? 0.24 : 1)
    if (t >= 89) break
    if (beat % 4 === 0) {
      note(t, 2.55, root, 0.032 * vol, 0.092, 2.55)
      note(t, 2.34, root * 3, 0.0084 * vol, 0.23, 2.39)
    }
    if (beat % 4 === 0) {
      for (const [j, pitch] of top.slice(0, 3).entries()) {
        note(t + 0.035 * j, 3.16, pitch * 0.5, 0.0105 * vol, 0.38, 1.8, false, 0.46 * (j - 1))
        note(t + 0.15 + 0.05 * j, 2.8, pitch * 0.501, 0.006 * vol, 0.54, 2, false, 0.32 * (1 - j))
      }
    }
    if (beat % 2 === 0 || racing) note(t, 0.38, 51, 0.039 * vol, 0.006, 5, true)
    if (!inFlight && beat % 2 === 0) note(t + 0.016, 0.8, top[beat % 4], 0.015 * vol, 0.018)
    // Four notes passed between two registers like pilots trading the line.
    // Let the miss breathe, then tighten the subdivision in the sprint.
    if (beat % 2 === 1 && !inFlight) {
      const choice = [1, 2, 1, 3, 1, 2, 0, 1][Math.floor(beat / 2) % 8]
      note(t + 0.009, 1.14, top[choice] / 2, 0.021 * vol, 0.021, 3.7, false, beat % 4 === 1 ? -0.48 : 0.48)
      note(t + 0.021, 0.41, top[choice], 0.006 * vol, 0.009, 3.8, false, beat % 4 === 1 ? 0.55 : -0.55)
    }
    if (beat % 4 === 2) {
      note(t, 0.24, 176, 0.017 * vol, 0.004, 6, true)
      note(t + 0.014, 0.22, 932, 0.0041 * vol, 0.005, 4, true)
    }
    if (racing) {
      if (t < 44)
        note(t + 0.252, 0.54, top[(beat + 1) % 4] * 2, 0.004 * vol, 0.014, 4, false, beat % 2 ? 0.64 : -0.64)
      note(t + 0.257, 0.24, root * 2, 0.013 * vol, 0.011, 2.95)
    }
    if (stress) note(t + 0.377, 0.23, top[(beat + 3) % 4], 0.0051, 0.005)
  }
  for (const t of [0, 3.5, 7, 14.5, 22.5, 31.32, 40, 44, 54.16, 56.5, 60.5, 64, 72.5, 81.5, 88.5]) {
    for (const [i, hz] of [293.665, 440, 587.33, 880].entries())
      note(t + 0.077 * i, 1.84, hz, 0.0168, 0.011, 3.7)
  }
  for (const [i, hz] of [73.416, 146.832, 220, 293.665, 440, 554.365, 739.989, 880].entries())
    note(88.5 + i * 0.08, 4.1, hz, i < 3 ? 0.021 : 0.012, 0.075, 2.64, false, i % 2 ? 0.35 : -0.35)
  // Keep game cues centered. Only the original accompaniment moves between
  // speakers. Soft peak control leaves room for the actual paper impulses.
  const stereo = new Float32Array(audio.length * 2)
  for (let i = 0; i < audio.length; i++) {
    const fade = Math.min(1, i / 480, (audio.length - 1 - i) / (rate * 0.66))
    const left = audio[i] + sides[i],
      right = audio[i] - sides[i]
    const peak = Math.max(Math.abs(left), Math.abs(right))
    const scale = fade * (peak > 0.000001 ? Math.tanh(peak * 8) / (peak * 8) : 1)
    stereo[2 * i] = left * scale
    stereo[2 * i + 1] = right * scale
  }
  return Buffer.from(stereo.buffer)
}
