// Camera cuts are at 1x. Every game view comes from one local Chrome session.
// The separate lower strip and SRT share frame boundaries and exact English copy.
export const fps = 60
export const frame = t => Math.round(t * fps)
export const at = {
  starts: [5, 46, 87.5, 141.5],
  handoffs: [42.5, 83.5, 138],
  download: 125.75,
  card: 128.62,
  closeCard: 132.34,
  challenge: 133.02,
  link: 133.85,
  closeLink: 137.28,
  board: 179.02,
  closeBoard: 183,
  operator: 183.54,
  inspector: 185.04,
  stats: 185.85
}
export const sourceSeconds = 206
const [first, rescue, perfect, wide] = at.starts
const shots = [
  ['hook', first + 0.5, 3.5],
  ['invitation', 0.5, 3.5],
  ['partners', 84, 3.5],
  ['solo', wide, 4],
  ['duo', perfect, 4],
  ['tear', first + 8.25, 4],
  ['handoff', 42.75, 3],
  ['save', rescue + 5.25, 8],
  ['station', rescue + 13.25, 6.5, 'split'],
  ['crowd', rescue + 32.5, 4, 'wall'],
  ['finale', perfect + 23.5, 12.5],
  ['keepsake', perfect + 36, 4],
  ['tapestry', 190, 3.5, 'poster'],
  ['offline', 128, 4],
  ['challenge', 132, 4.5],
  ['winners', 178.5, 4],
  ['controls', 183.65, 5],
  ['evidence', 193.5, 7, 'proof'],
  ['close', 200.5, 4, 'cover']
]
let cursor = 0
export const cutList = shots.map(([name, t, d, view = 'game']) => {
  const cut = { name, source: frame(t), length: frame(d), start: cursor, view }
  cursor += cut.length
  return cut
})
export const seconds = cursor / fps
export const cues = [
  [0, 3.5, 'Line up the wingtips. Release on gold.', 'The fold'],
  [3.5, 7, 'One button. Nine stitches. A 36-second flight.', 'How to play'],
  [7, 10.5, 'Your gold becomes the next pilot’s blue.', 'The relay'],
  [10.5, 14.5, 'Reach for all three stars to bank 390 Solo points.', 'Solo'],
  [14.5, 18.5, 'Mirror that same wing for 480 Duo points.', 'Duo'],
  [18.5, 22.5, 'Hold too long and the wing tears.', 'The risk'],
  [22.5, 25.5, 'Pilot 001 left a gap on stitch three.', 'Handoff'],
  [25.5, 28.5, 'Build a streak before the gap.', 'Rescue'],
  [28.5, 31.25, 'Reach past the gold to catch the stray star.', 'Rescue'],
  [31.25, 33.5, 'Clutch Rescue! The streak survives.', 'Rescue'],
  [33.5, 36.75, 'The next fold keeps its multiplier.', 'Streak'],
  [36.75, 40, 'A second window brings the crowd in.', 'Live'],
  [40, 44, 'Pilot 002 sets a new Duo record.', 'Live'],
  [44, 47.5, 'Can the next pair beat 14,960?', 'Finale'],
  [47.5, 50.5, 'The melody climbs. Each fold pays double.', 'Finale'],
  [50.5, 54, 'Go for a ninth perfect fold.', 'Finale'],
  [54, 56.5, 'Nine butterflies. One last flight.', 'Finale'],
  [56.5, 60.5, 'Nine perfect matches earn 17,280 Duo points.', 'A new best'],
  [60.5, 64, 'Both paths are woven into a 3600 × 2280 poster.', 'The print'],
  [64, 68, 'Scan the score as text, even offline.', 'Score card'],
  [68, 72.5, 'On a hosted site, share a link to play the same wing.', 'Local demo'],
  [72.5, 76.5, 'Pilot 004 takes Solo. Pilots 002 and 003 keep Duo.', 'Daily boards'],
  [76.5, 81.5, 'Staff can replay every input and review local playtest totals.', 'Booth tools'],
  [81.5, 85, 'A stuck key used to beat teamwork in 43 of 45 trials.', 'Fair play'],
  [85, 88.5, 'Now teamwork wins all 45. None of 810 fixed rhythms ranked.', 'Local tests'],
  [88.5, 92.5, 'I folded the left wing. Can you make it fly?', 'Your turn']
]
const stamp = t => {
  const m = Math.round(t * 1000)
  const pad = (v, n = 2) => String(v).padStart(n, '0')
  return '00:' + pad(Math.floor(m / 60000)) + ':' + pad(Math.floor(m / 1000) % 60) + ',' + pad(m % 1000, 3)
}
export function subtitles() {
  return cues
    .map(([start, end, line], i) => i + 1 + '\n' + stamp(start) + ' --> ' + stamp(end) + '\n' + line + '\n')
    .join('\n')
}
