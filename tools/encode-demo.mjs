import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { ffmpeg, inspect, processMedia, loudness } from './media-runtime.mjs'
import { fps, seconds, frame } from './film-plan.mjs'

// One EBU R128 measurement of the stereo master, one gain for both encodes.
// Leave headroom for AAC and Opus reconstruction, including intersample peaks.
export function gainFor(file) {
  assert.equal(statSync(file).size, seconds * 48000 * 8)
  const original = loudness(file, true)
  const gainDb = +Math.min(-16 - original.lufs, -2 - original.truePeakDb).toFixed(2)
  assert.ok(Number.isFinite(gainDb) && original.lufs > -60)
  return { original, gainDb }
}

export async function encode(folder) {
  const sound = join(folder, 'mix.f32')
  const mix = gainFor(sound)
  const hashes = readFileSync(join(folder, 'frame-sha256.txt'), 'utf8').trim().split(/\r?\n/)
  assert.equal(hashes.length, frame(seconds))
  for (const [i, hash] of hashes.entries()) {
    const bytes = readFileSync(join(folder, 'frames', String(i).padStart(6, '0') + '.png'))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, 'Lost or replaced source frame ' + i)
  }
  const mp4 = join(folder, 'SKYLOOM_Demo.mp4')
  const webm = join(folder, 'SKYLOOM_Demo.webm')
  const common = [
    '-t',
    String(seconds),
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-g',
    String(2 * fps),
    '-ar',
    '48000',
    '-ac',
    '2',
    '-b:a',
    '192k',
    '-map_metadata',
    '-1',
    '-metadata',
    'title=SKYLOOM | The Other Wing',
    '-metadata:s:a:0',
    'language=eng'
  ]
  const args = [
    '-hide_banner',
    '-nostdin',
    '-v',
    'warning',
    '-xerror',
    '-y',
    '-progress',
    'pipe:1',
    '-framerate',
    String(fps),
    '-start_number',
    '0',
    '-i',
    join(folder, 'frames', '%06d.png'),
    '-f',
    'f32le',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-i',
    sound,
    '-filter_complex',
    '[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,split=2[avc][vp9];[1:a]volume=' +
      mix.gainDb +
      'dB,asplit=2[aac][opus]',
    '-map',
    '[avc]',
    '-map',
    '[aac]',
    ...common,
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-level:v',
    '4.2',
    '-preset',
    'slow',
    '-crf',
    '16.5',
    '-threads',
    '8',
    '-maxrate',
    '28M',
    '-bufsize',
    '48M',
    '-c:a',
    'aac',
    '-movflags',
    '+faststart',
    '-video_track_timescale',
    '60000',
    mp4,
    '-map',
    '[vp9]',
    '-map',
    '[opus]',
    ...common,
    '-c:v',
    'libvpx-vp9',
    '-deadline',
    'good',
    '-cpu-used',
    '3',
    '-threads',
    '10',
    '-tile-columns',
    '2',
    '-row-mt',
    '1',
    '-lag-in-frames',
    '25',
    '-auto-alt-ref',
    '1',
    '-crf',
    '26',
    '-b:v',
    '0',
    '-c:a',
    'libopus',
    webm
  ]
  const begin = performance.now()
  let last = 0
  console.log('Encoding H.264 and VP9 from the same verified PNG frames', mix)
  await processMedia(ffmpeg, args, buf => {
    const n = Number(buf.toString().match(/(?:^|\n)frame=\s*(\d+)/)?.[1])
    if (!n || n < last + 300) return
    last = n
    console.log(
      'encode',
      n,
      'of',
      frame(seconds),
      'remaining ~',
      Math.round(((performance.now() - begin) * (frame(seconds) - n)) / n / 1000),
      's'
    )
  })
  const reports = []
  for (const [file, picture, codec] of [
    [mp4, 'h264', 'aac'],
    [webm, 'vp9', 'opus']
  ]) {
    const info = await inspect(file)
    const v = info.streams.find(s => s.codec_type === 'video')
    const a = info.streams.find(s => s.codec_type === 'audio')
    assert.deepEqual(
      [v.codec_name, v.width, v.height, v.r_frame_rate, a.codec_name, a.sample_rate, a.channels],
      [picture, 1920, 1080, '60/1', codec, '48000', 2]
    )
    assert.ok(Math.abs(Number(info.format.duration) - seconds) < 0.035)
    reports.push(info)
    console.log(picture, info.format)
  }
  const result = { reports, mix, elapsedSeconds: Math.round((performance.now() - begin) / 1000) }
  writeFileSync(join(folder, 'encode.json'), JSON.stringify(result, null, 2) + '\n')
  return result
}
