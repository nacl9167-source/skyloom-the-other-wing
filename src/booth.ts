// Booth transitions and input latching are independent of the physics clock.
import { END, HZ } from './physics.ts'
import { toggleAt } from './archive.ts'
export type Mode = 'home' | 'handoff' | 'play' | 'auto' | 'result' | 'inspect'
export const IDLE_MS = 15000
export const MIN_LAUNCH = Math.round(0.4 * HZ)
export function canIdle(mode: Mode, held: boolean, playing: boolean) {
  return mode === 'inspect' ? !playing : mode === 'play' ? !held : mode !== 'auto'
}
export class Controls {
  private readonly launchPulse: boolean
  constructor(launchPulse = true) {
    this.launchPulse = launchPulse
  }
  private sources = new Set<string>()
  private latched = false
  private tap = false
  private pending = false
  private impulseEnd = 0
  get held() {
    return this.sources.size > 0
  }
  cancelPresses() {
    this.sources.clear()
    this.pending = false
    this.impulseEnd = 0
    this.tap = false
  }
  clear() {
    this.cancelPresses()
    this.latched = false
  }
  press(source: string) {
    const first = !this.held
    this.sources.add(source)
    if (first) this.pending = true
    return first
  }
  release(source: string) {
    this.sources.delete(source)
  }
  // Save the applied lift after the minimum take-off pulse. A tap is a clean
  // launch and the tape still fully determines every position.
  apply(tick: number, edges: number[]) {
    // A complete press and release can arrive between two paints. Only give
    // an otherwise lost tap 50 ms of lift. Sampled holds keep their real edges.
    if (this.pending && !this.held && !this.latched) this.impulseEnd = tick + HZ / 20
    this.pending = false
    if (!this.held && tick < 18) this.tap = true
    if (this.held && tick >= 18) this.tap = false
    const down = this.held || (this.launchPulse && this.tap && tick < MIN_LAUNCH) || tick < this.impulseEnd
    if (this.latched !== down && tick < END) toggleAt(edges, tick)
    this.latched = down
    return down
  }
}
