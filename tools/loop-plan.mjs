import { at, cutList, fps, frame } from './film-plan.mjs'
import { HZ } from '../src/physics.ts'
import { models } from './wing-runs.mjs'

export const loopRate = 20
const stride = fps / loopRate
const runFrame = (cutName, run, tick) => {
  const cut = cutList.find(c => c.name === cutName)
  return cut.start + frame(at.starts[run]) - cut.source + Math.ceil((tick * fps) / HZ)
}
const closure = runFrame('hook', 0, models[0].stitches[0].tick)
const rescue = runFrame('save', 1, models[1].stitches[2].tick)
const finale = runFrame('finale', 2, models[2].stitches[8].tick)
const print = cutList.find(c => c.name === 'tapestry').start

function shot(from, to, message, step = stride) {
  const frames = []
  for (let n = from; n < to; n += step) frames.push({ n, message })
  return frames
}
// Overlap *moving* pictures around the edit, then rotate the loop so
// the file boundary is between consecutive native-motion samples.
function join(a, b, count) {
  const cross = b.slice(0, count).map(({ n, message }, i) => {
    const previous = a[a.length - count + i]
    const alpha = 0.5 - 0.5 * Math.cos((Math.PI * (i + 1)) / (count + 1))
    return { n: previous.n, next: n, alpha, message: alpha < 0.5 ? previous.message : message }
  })
  return [...a.slice(0, -count), ...cross, ...b.slice(count)]
}
function loop(frames, first, fade = 6) {
  const pivot = frames.findIndex(s => s.n >= first && !s.next)
  return join(frames.slice(pivot), frames.slice(0, pivot), fade)
}

export const loops = [
  {
    file: '01-symmetry-loop.gif',
    title: 'Perfect Symmetry',
    alt: 'The gold line lights up. Two wings snap into one paper butterfly.',
    still: '03-symmetry.png',
    frames: loop(
      [
        ...shot(0, closure, 'Match the tips. Release on gold.'),
        ...shot(closure, closure + 15, 'Two paths, one butterfly.'),
        ...shot(closure + 15, closure + 35, 'Two paths, one butterfly.', 2),
        ...shot(closure + 35, closure + 68, 'Two paths, one butterfly.')
      ],
      frame(1.05)
    )
  },
  {
    file: '02-clutch-rescue.gif',
    title: 'Clutch Rescue',
    alt: 'A broken blue wing leaves a stray star. The next pilot catches it and saves the streak.',
    still: '04-clutch.png',
    frames: loop(
      join(
        shot(frame(20.15), frame(22.48), 'The first pilot tears a wing.'),
        [
          ...shot(rescue - 174, rescue, 'Stretch for the stray blue star.'),
          ...shot(rescue, rescue + 12, 'Wing mended. Streak saved.'),
          ...shot(rescue + 12, rescue + 36, 'Wing mended. Streak saved.', 2),
          ...shot(rescue + 36, rescue + 63, 'Wing mended. Streak saved.')
        ],
        5
      ),
      frame(20.65)
    )
  },
  {
    file: '03-finale-poster.gif',
    title: 'The Final Flight',
    alt: 'Nine folded butterflies fly through the gate and reappear on a woven sky poster.',
    still: '05-finale.png',
    frames: loop(
      join(
        shot(finale + 6, frame(56.5), 'Nine butterflies take flight.'),
        shot(print, print + frame(2.8), 'Save your 3600 × 2280 poster.'),
        6
      ),
      finale + 69,
      7
    )
  }
]
