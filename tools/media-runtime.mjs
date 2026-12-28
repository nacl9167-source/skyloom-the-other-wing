// Recording utilities are installed separately. The deployed game never ships
// an encoder, a browser binary, a remote recording SDK or an API key.
import { createRequire } from 'node:module'
import { spawn, spawnSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const requireMedia = createRequire(new URL('./media/package.json', import.meta.url))
const tmp = fileURLToPath(new URL('../.tmp/', import.meta.url))
mkdirSync(tmp, { recursive: true })
function binary(pkg) {
  try {
    return requireMedia(pkg).path
  } catch (err) {
    throw new Error('Run npm run record:setup before encoding or checking the film.', { cause: err })
  }
}
export const ffmpeg = binary('@ffmpeg-installer/ffmpeg')
export const probe = binary('@ffprobe-installer/ffprobe')

export function loudness(file, raw = false) {
  const format = raw ? ['-f', 'f32le', '-ac', '2', '-ar', '48000'] : []
  const run = spawnSync(
    ffmpeg,
    [
      '-hide_banner',
      '-nostdin',
      '-nostats',
      '-xerror',
      ...format,
      '-i',
      file,
      '-vn',
      '-af',
      'ebur128=peak=true:framelog=verbose',
      '-f',
      'null',
      '-'
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 120000 }
  )
  if (run.status !== 0) throw run.error ?? Error(run.stderr.slice(-1200))
  const value = pattern => {
    const m = run.stderr.match(pattern)
    if (!m) throw Error('Missing EBU R128 summary ' + run.stderr.slice(-500))
    return Number(m[1])
  }
  return {
    lufs: value(/\bI:\s+(-?[\d.]+) LUFS/),
    lra: value(/\bLRA:\s+([\d.]+) LU/),
    truePeakDb: value(/Peak:\s+(-?[\d.]+) dBFS/)
  }
}

// Chrome screenshots can be RGB or RGBA. Changing formats inside the SSIM
// filter reopens its statistics file, silently dropping the earlier segments.
// Stream a fixed-format reference to an independent filter at constant memory.
export async function streamReference(sourceArgs, comparisonArgs) {
  const options = { windowsHide: true, env: { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp } }
  const source = spawn(ffmpeg, sourceArgs, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
  const compare = spawn(ffmpeg, comparisonArgs, { ...options, stdio: ['pipe', 'ignore', 'pipe'] })
  const ended = child =>
    new Promise((ok, fail) => {
      let log = ''
      child.stderr.on('data', b => {
        log = (log + b).slice(-2500)
      })
      child.on('error', fail)
      child.on('close', status =>
        status === 0 ? ok() : fail(new Error('Frame comparison ' + status + ' ' + log))
      )
    })
  try {
    await Promise.all([ended(source), ended(compare), pipeline(source.stdout, compare.stdin)])
  } catch (error) {
    source.kill()
    compare.kill()
    throw error
  }
}

// Stream decoded frames instead of buffering the full uncompressed movie.
export function processMedia(program, args, consume, diagnostics) {
  return new Promise((done, reject) => {
    let stderr = ''
    const chunks = []
    const child = spawn(program, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp }
    })
    child.on('error', reject)
    child.stdout.on('data', chunk => {
      if (!consume) chunks.push(chunk)
      else
        try {
          consume(chunk)
        } catch (e) {
          child.kill()
          reject(e)
        }
    })
    child.stderr.on('data', chunk => {
      diagnostics?.(chunk.toString())
      stderr = (stderr + chunk).slice(-4000)
    })
    child.on('close', code => {
      if (code !== 0) reject(new Error('Media command returned ' + code + ' ' + stderr))
      else done(Buffer.concat(chunks))
    })
  })
}
export async function inspect(path) {
  const raw = await processMedia(probe, [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_name,codec_type,width,height,channels,r_frame_rate,avg_frame_rate,sample_rate,pix_fmt,color_space,color_transfer,color_primaries:format=duration,size',
    '-of',
    'json',
    path
  ])
  return JSON.parse(raw.toString('utf8'))
}
