import { END } from '../src/physics.ts'

// The original 29 x 5 x 3 grid. Keep the exact edge rounding and phase.
export const periods = [
  8, 12, 15, 20, 24, 30, 40, 48, 60, 80, 90, 96, 120, 144, 180, 210, 240, 270, 300, 330, 360, 390, 420, 450,
  480, 510, 540, 570, 600
]
export const extraPeriods = [
  33, 47, 66, 98, 129, 172, 212, 254, 321, 343, 395, 427, 448, 487, 516, 524, 548, 561, 576, 587, 609, 630,
  700, 720, 840
]
export function cycles(period: number, duty: number, phase: number) {
  const edges: number[] = []
  for (let k = phase; k < END; k += period) {
    edges.push(k)
    const up = k + Math.max(1, Math.round(period * duty))
    if (up < END) edges.push(up)
  }
  return edges
}
export function fixedInputs(grid = periods) {
  return grid.flatMap(period =>
    [0.2, 0.35, 0.5, 0.65, 0.8].flatMap(duty =>
      [0, Math.round(period / 3), Math.round((2 * period) / 3)].map(phase => cycles(period, duty, phase))
    )
  )
}
export const pairs = Array.from({ length: 45 }, (_, k) => ({
  margin: (Math.floor(k / 5) + 1) / 10,
  delay: 6 * (k % 5)
}))
