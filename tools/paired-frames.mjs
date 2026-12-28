// A proof sheet of the original measured frames, with a 2x2 box average
// applied to both columns. No crop, caption overlay or exposure adjustment.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { hash } from './distribution.mjs'

export function pairedFrames(dir, measurements) {
  const ticks = [186, 342, 3338, 4170]
  const { width, height } = measurements.viewport
  assert.deepEqual([width, height, measurements.dpr], [1440, 900, 1])
  assert.deepEqual(
    measurements.runs.map(r => r.id),
    ['M5', 'M6']
  )
  const sheet = new PNG({ width, height: (height / 2) * ticks.length })
  for (const [row, tick] of ticks.entries()) {
    for (const [col, run] of measurements.runs.entries()) {
      const raw = readFileSync(join(dir, run.id + '-' + tick + '.png'))
      assert.equal(hash(raw), run.images[tick])
      const image = PNG.sync.read(raw)
      assert.deepEqual([image.width, image.height], [width, height])
      const p = image.data
      for (let y = 0; y < height; y += 2) {
        for (let x = 0; x < width; x += 2) {
          const dest = 2 * ((row * height + y) * width + col * width + x)
          for (let c = 0; c < 4; c++) {
            const i = 4 * (y * width + x) + c,
              j = i + 4 * width
            sheet.data[dest + c] = Math.round((p[i] + p[i + 4] + p[j] + p[j + 4]) / 4)
          }
        }
      }
    }
  }
  const bytes = PNG.sync.write(sheet, { colorType: 2 })
  writeFileSync(join(dir, 'paired.png'), bytes)
  return { ticks, sha256: hash(bytes) }
}
