import { read, write } from './archive.ts'
import type { Frame } from './physics.ts'
import type { Stitch } from './stitch.ts'

// Constant-size aggregate only. No timestamps, identities, tapes, or network.
export const TRIAL_SLOT = 'skyloom.wings.trials.v1'
function empty() {
  return {
    plays: 0,
    finished: 0,
    restarts: 0,
    reached: 0,
    firstTick: 0,
    firstSum: 0,
    solo: 0,
    duo: 0,
    bestSolo: 0,
    bestDuo: 0,
    eligible: 0,
    perfect: 0,
    rescued: 0,
    early: 0,
    late: 0,
    idle: 0,
    empty: 0,
    blue: 0
  }
}
export type Counts = ReturnType<typeof empty>
export function readCounts(raw: string | null): Counts {
  const saved = empty()
  if (!raw) return saved
  try {
    const data = JSON.parse(raw)
    for (const k of Object.keys(saved) as (keyof Counts)[]) {
      if (!Number.isSafeInteger(data[k]) || data[k] < 0) return empty()
      saved[k] = data[k]
    }
    return saved.finished <= saved.plays &&
      saved.restarts <= saved.plays &&
      saved.reached <= saved.plays &&
      saved.perfect <= saved.eligible
      ? saved
      : empty()
  } catch {
    return saved
  }
}

export class Trials {
  counts = readCounts(read(TRIAL_SLOT))
  local = true
  private active = false
  private folded = false
  private save() {
    this.local = write(TRIAL_SLOT, JSON.stringify(this.counts))
  }
  begin(retry: boolean) {
    this.active = true
    this.folded = false
    this.counts.plays++
    if (retry) this.counts.restarts++
    this.save()
  }
  // Keep already played stitches when a pilot retries. Each missed stitch
  // has one final cause, even if an earlier short stroke was corrected.
  stitch(s: Stitch, broken: boolean) {
    if (!this.active) return
    const a = this.counts
    if (!broken) a.eligible++
    if (s.perfect) a.perfect++
    if (s.rescue) a.rescued++
    if (s.miss) a[s.miss]++
    if (s.relay && !this.folded) {
      this.folded = true
      if (!a.reached) a.firstTick = s.tick
      a.reached++
      a.firstSum += s.tick
    }
    this.save()
  }
  finish(f: Frame) {
    if (!this.active) return
    this.active = false
    const a = this.counts
    a.finished++
    a.solo += f.solo
    a.duo += f.relay
    a.bestSolo = Math.max(a.bestSolo, f.solo)
    a.bestDuo = Math.max(a.bestDuo, f.relay)
    this.save()
  }
  clear() {
    // A reset during a paused flight must not reintroduce half a session.
    this.active = false
    this.counts = empty()
    this.save()
  }
}
