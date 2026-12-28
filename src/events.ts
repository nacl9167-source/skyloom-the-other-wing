// The wall is a passive subscriber. Only one station owns scoring and clock.
import { multiplier, type Frame } from './physics.ts'
export type EventKind = 'flight' | 'gate' | 'finish' | 'wait' | 'idle'
export const FEED = 'skyloom.wings.live.v2'
export type AudienceEvent = {
  kind: EventKind
  id: number
  partner: number
  demo: boolean
  gate: number
  knots: number
  streak: number
  factor: number
  relay: number
  mask: number
  hits: number
  record: boolean
  final: boolean
  broken: boolean
  perfect: boolean
  saved: boolean
  clutch: boolean
}
export function stateForWall(
  kind: EventKind,
  id: number,
  partner: number,
  demo: boolean,
  f: Frame,
  mask: number,
  hits: number,
  record = false,
  broken = false
): AudienceEvent {
  const gate = Math.min(9, f.gates + (kind === 'gate' ? 0 : 1))
  const bit = 1 << (gate - 1)
  const wing = 'joined' in f
  const next = wing && gate > f.gates ? 1 : 0
  return {
    kind,
    id,
    partner,
    demo,
    gate,
    knots: f.knots,
    streak: f.streak,
    factor: broken ? 1 : multiplier(f.streak + next) * (wing && gate >= 7 ? 2 : 1),
    broken,
    perfect: 'perfect' in f && !!(Number(f.perfect) & bit),
    saved: 'rescued' in f && !!(Number(f.rescued) & bit),
    clutch: 'clutch' in f && !!(Number(f.clutch) & bit),
    relay: f.relay,
    mask,
    hits,
    record: record && f.relay > 0 && f.gates === 9,
    final: f.gates === 9
  }
}
export function openFeed(observer?: (s: AudienceEvent) => void) {
  let latest: AudienceEvent | undefined
  let channel: BroadcastChannel | undefined
  try {
    channel = new BroadcastChannel(FEED)
  } catch {
    return (_: AudienceEvent) => {}
  }
  channel.onmessage = ({ data }) => {
    if (data === 'watch') {
      if (!observer && latest) channel?.postMessage(latest)
    } else if (
      data &&
      typeof data === 'object' &&
      Number.isInteger(data.id) &&
      data.gate >= 1 &&
      data.gate <= 9
    )
      observer?.(data)
  }
  if (observer) channel.postMessage('watch')
  return (s: AudienceEvent) => {
    latest = s
    channel?.postMessage(s)
  }
}
