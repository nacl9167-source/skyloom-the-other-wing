import { PNG } from 'pngjs'

// Use the composited browser image. A healthy canvas backing store can be
// missing from a screenshot when the display surface never presents.
export function readSky(bytes, box = [0.04, 0.2, 0.96, 0.76], threshold = 105) {
  const { width, height, data } = PNG.sync.read(bytes)
  const [x0, y0, x1, y1] = box
  let blue = 0,
    lit = 0,
    low = 255,
    high = 0,
    n = 0
  const stride = Math.max(1, Math.floor(width / 130))
  for (let y = Math.round(y0 * height); y < y1 * height; y += stride) {
    for (let x = Math.round(x0 * width); x < x1 * width; x += stride) {
      const i = (y * width + x) * 4,
        b = data[i + 2]
      blue += b
      low = Math.min(b, low)
      high = Math.max(b, high)
      if (b > threshold && b - data[i] > 28) lit++
      n++
    }
  }
  return { width, height, mean: Math.round(blue / n), contrast: high - low, sky: Math.round((lit / n) * 100) }
}
