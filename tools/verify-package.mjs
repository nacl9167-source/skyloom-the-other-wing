// Verify both transport integrity and the content a recipient gets. Check ZIP
// directory metadata and CRCs separately from the release SHA-256 manifests.
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, posix } from 'node:path'
import { unzipSync } from 'fflate'
import { siteFiles, offline, file, out, hash, manifest, collect, handoffCopy } from './distribution.mjs'
import { loops, loopRate } from './loop-plan.mjs'
import { checkInspection } from './inspection-evidence.mjs'
import { reference } from '../tests/wing-baselines.mjs'
import { deployment } from '../tests/deployment.mjs'
import { guide } from '../tests/submission-page.mjs'
import { subtitles } from './film-plan.mjs'

const folder = resolve('.tmp', 'pack6-check')
mkdirSync(folder, { recursive: true })
const read = path => file(join(out, path))
const result = { archives: {}, checks: {} }
const text = data => Buffer.from(data).toString('utf8')
const checked = (a, b, caption) => assert.equal(hash(a), hash(b), caption)
const web = 'SKYLOOM_Web.zip',
  source = 'SKYLOOM_Source.zip',
  bundle = 'SKYLOOM_Submission.zip'
const release = existsSync('docs/SUBMISSION_GUIDE.md') && !process.argv.includes('--public')
const sums = 'SHA256SUMS.txt'
const proof = 'docs/jetbrains-inspection/M6'
const evidence = 'docs/evidence/M6'
const json = path => JSON.parse(file(path))
function unpack(name, raw) {
  const data = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength)
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  assert.ok(end >= 0 && end + 22 + data.readUInt16LE(end + 20) === data.length, name + ' ZIP trailer')
  const count = data.readUInt16LE(end + 10)
  assert.equal(data.readUInt16LE(end + 8), count)
  let at = data.readUInt32LE(end + 16)
  assert.equal(at + data.readUInt32LE(end + 12), end)
  const entries = new Map()
  for (let i = 0; i < count; i++) {
    assert.equal(data.readUInt32LE(at), 0x02014b50)
    const size = data.readUInt32LE(at + 24)
    const local = data.readUInt32LE(at + 42)
    const length = data.readUInt16LE(at + 28)
    const key = data.toString('utf8', at + 46, at + 46 + length)
    assert.match(key, /^[.A-Za-z0-9_/-]+$/)
    assert.ok(
      !key.startsWith('/') && !key.split('/').some(s => s === '.' || s === '..') && !entries.has(key),
      key
    )
    assert.ok(
      !/(^|\/)(?:\.git|node_modules|\.tmp|\.env(?:\..+)?|\.npmrc|workspace\.xml|dist|PROJECT_STATE\.md|ITERATION_LOG\.md)(?:\/|$)/i.test(
        key
      ),
      key
    )
    assert.equal(data.readUInt16LE(at + 8) & 1, 0)
    assert.equal(data.readUInt32LE(local), 0x04034b50)
    assert.equal(data.toString('utf8', local + 30, local + 30 + data.readUInt16LE(local + 26)), key)
    const crc = data.readUInt32LE(at + 16)
    entries.set(key, { size, crc })
    at += 46 + length + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32)
  }
  assert.equal(at, end)
  const files = unzipSync(data)
  assert.equal(Object.keys(files).length, count)
  for (const [key, e] of entries) {
    assert.equal(files[key].length, e.size, key)
    assert.equal(crc32(files[key]), e.crc, key + ' CRC')
  }
  result.archives[name] = { count, bytes: data.length, sha256: hash(data) }
  console.log(name, count, 'entries CRC OK', hash(data))
  return files
}
function markdown(files) {
  for (const [key, bytes] of Object.entries(files)) {
    if (!key.endsWith('.md')) continue
    for (const [, url] of text(bytes).matchAll(/]\(([^)\s]+)\)/g)) {
      if (url.startsWith('https://')) continue
      const path = posix.join(posix.dirname(key), url.split('#')[0])
      assert.ok(files[path], key + ' broken reference to ' + url)
    }
  }
}
function assertSources(files) {
  const media = loops.map(({ file }) => 'deliverables/Gallery/' + file)
  assert.deepEqual(
    Object.keys(files)
      .filter(key => key.startsWith('deliverables/'))
      .sort(),
    media
  )
  for (const k of [
    'package.json',
    'package-lock.json',
    'README.md',
    'LICENSE',
    'index.html',
    'Play-SKYLOOM.cmd',
    'docs/AI_SHOWCASE.md',
    '.idea/inspectionProfiles/SKYLOOM.xml',
    'public/qr-license.txt',
    'tools/media/package-lock.json',
    ...collect('src', /\.(?:css|ts|svg|png)$/),
    ...collect('tests', /\.(?:ts|mjs)$/),
    ...collect('tools', /\.(?:mjs|html)$/)
  ])
    assert.ok(files[k], k)
  for (const [key, bytes] of Object.entries(files)) {
    assert.doesNotMatch(
      key,
      /^docs\/(?:DEVPOST_SUBMISSION|SUBMISSION_GUIDE|JETBRAINS_5_MIN)|^\.idea\/(?!runConfigurations|inspectionProfiles)/
    )
    if (key.startsWith('tests/fixtures/')) continue
    checked(bytes, file(key), key)
  }
  for (const id of ['m4', 'c']) {
    const key = 'tests/fixtures/' + id + '.zip'
    const filesInZip = unpack(key, files[key])
    const expected = reference(id)
    checked(files[key], expected.archive, key)
    assert.ok(filesInZip['src/physics.ts'] && filesInZip['index.html'])
  }
  markdown(files)
  assert.ok(text(files.LICENSE).includes('MIT License'))
}
function inspection(files) {
  let profile
  for (const label of ['M5/before', 'M5/review', 'M5/after', 'M6/before', 'M6/after']) {
    const prefix = 'docs/jetbrains-inspection/' + label + '/'
    const run = JSON.parse(text(files[prefix + 'run.json']))
    assert.equal(run.exit, 0)
    assert.equal(run.version, '2026.2.3')
    const log = text(files[prefix + 'console.txt'])
    assert.ok(log.includes("Inspecting with the 'SKYLOOM' profile"))
    assert.equal(run.profile, profile ?? hash(file('.idea/inspectionProfiles/SKYLOOM.xml')))
    profile = run.profile
    for (const part of ['stitch', 'wing-scene', 'butterfly', 'trials', 'sound', 'guidance', 'poster']) {
      const key = 'src/' + part + '.ts'
      assert.ok(run.sources[key] && log.includes(key.replaceAll('/', '\\')), key)
    }
    const records = { 'console.txt': files[prefix + 'console.txt'], 'run.json': files[prefix + 'run.json'] }
    for (const name of run.reports) records['reports/' + name] = files[prefix + 'reports/' + name]
    checked(files[prefix + sums], manifest(records), label + ' inspection fingerprints')
    if (prefix.startsWith(proof + '/')) {
      const summary = checkInspection(records)
      result.checks[label + '/businessTS'] = summary.sourceIssues.length
      if (label === 'M6/after') assert.deepEqual(summary.sourceIssues, [])
    }
    if (label === 'M6/after') {
      for (const [path, digest] of Object.entries(run.sources)) {
        assert.equal(hash(file(path)), digest, 'Inspection out of date for ' + path)
      }
    }
    result.checks[label] = { inputs: Object.keys(run.sources).length, xml: run.reports.length }
  }
}
function assertVideo(files) {
  const report = json(evidence + '/video.json')
  const capture = json(evidence + '/capture.json')
  const reels = json(evidence + '/loops.json')
  assert.equal(reels.master, capture.hashes)
  assert.equal(reels.loops.length, 3)
  for (const [i, spec] of loops.entries()) {
    const rec = reels.loops[i]
    const name = 'Gallery/' + spec.file
    const gif = files[name]
    assert.equal(rec.file, spec.file)
    assert.equal(hash(gif), rec.sha256)
    assert.ok(gif.length === rec.bytes && gif.length < 5000000)
    assert.equal(text(gif.slice(0, 6)), 'GIF89a')
    assert.ok(
      Buffer.from(gif).includes(Buffer.from([78, 69, 84, 83, 67, 65, 80, 69, 50, 46, 48, 3, 1, 0, 0, 0]))
    )
    assert.deepEqual([rec.frames, rec.fps, rec.infinite], [spec.frames.length, loopRate, true])
    assert.ok(rec.width >= 512 && rec.minMeanLuma > 30 && rec.seamMeanDifference < rec.p95MeanDifference)
    for (const doc of ['README.md', 'docs/DEVPOST_SUBMISSION.md', 'SKYLOOM_Submission.html'])
      assert.ok(text(files[doc]).includes(name), doc + ' missing ' + name)
  }
  result.checks.loops = reels.loops.length
  const previous = json('docs/evidence/M5/video.json')
  for (const [path, digest] of Object.entries(report.files)) {
    assert.equal(hash(files[path]), digest, path)
    assert.notEqual(previous.files[path], digest, 'Stale M5 media ' + path)
  }
  assert.equal(text(files['SKYLOOM_Demo.srt']), subtitles())
  assert.equal(report.captions, 26)
  const screening = json(evidence + '/screening.json')
  const trials = json(evidence + '/playback-attempts.json')
  assert.equal(screening.guide, hash(files['SKYLOOM_Submission.html']))
  assert.notEqual(screening.guide, trials.localFilesBeforeInlinePlayer.guide)
  assert.deepEqual(screening.args, report.streams.mp4.playback.args)
  assert.deepEqual([screening.errors, screening.remoteRequests, screening.views.length], [[], 0, 2])
  for (const ext of ['mp4', 'webm']) {
    const name = 'SKYLOOM_Demo.' + ext
    const stage = screening.views.find(v => v.file === name)
    assert.equal(stage.sha256, report.files[name])
    assert.equal(trials.files[ext], stage.sha256)
    const run = stage.run
    assert.deepEqual([run.width, run.height, run.rate, run.elementMuted], [1920, 1080, 1, false])
    assert.deepEqual([run.frames, run.dropped, run.waiting], [5550, 0, []])
    assert.ok(Math.abs(run.elapsed - 92.5) < 1)
    const { packets, decode, sound, timeline, quality, playback } = report.streams[ext]
    assert.equal(packets.frames, 5550)
    assert.equal(packets.gaps, 0)
    assert.equal(packets.audioGaps, 0)
    assert.ok(timeline.programSeconds === 92.5 && Math.abs(timeline.startDeltaMs) < 500 / 60)
    assert.equal(timeline.decodedSamples - timeline.extraSamples, 4440000)
    assert.equal(decode.decoded, 5550)
    assert.equal(decode.black + decode.intervals, 0)
    assert.ok(sound.clipped === 0 && Math.abs(sound.lufs + 16) < 0.5 && sound.truePeakDb <= -1)
    assert.ok(sound.masterCorrelation > 0.975 && sound.folds.length === 7)
    for (const item of sound.folds) {
      assert.ok(Math.abs(item.offsetSamples) <= 48 && item.attackCorrelation > 0.75)
      assert.ok(item.onsetRiseDb > 6 && Math.max(item.oneFrameEarlyDb, item.oneFrameLateDb) < 6)
      assert.ok(item.secondStrikeDb > 0)
    }
    assert.ok(quality.frames === 5550 && quality.minimumSSIM > 0.9)
    assert.deepEqual(playback.errors, [])
    assert.deepEqual(playback.run.waiting, [])
    assert.equal(playback.run.dropped, 0)
    assert.equal(playback.run.frames, 5550)
    assert.equal(playback.codes.length, 2)
  }
  result.checks.video = true
}
function assertGame() {
  const get = id => json(evidence + '/' + id + '.json')
  const { c2 } = get('fairness')
  assert.equal(c2.pairs.rows.length, 45)
  for (const type of ['held', 'idle'])
    assert.deepEqual([c2.pairs[type].reversals, c2.pairs[type].ties], [0, 0])
  assert.equal(c2.fixed.runs + c2.extra.runs, 810)
  assert.equal(c2.fixed.soloEntries + c2.fixed.duoEntries + c2.extra.soloEntries + c2.extra.duoEntries, 0)
  assert.deepEqual(c2.fixedGaps, { ticks: [50, 47, 51, 49, 46, 48, 42, 41], totalTicks: 374, seconds: 3.12 })
  const booth = get('booth')
  assert.deepEqual(
    [booth.flights, booth.gateEvents, booth.spectatorWrites, booth.offline, booth.errors],
    [100, 900, 0, true, []]
  )
  const layout = get('layout')
  assert.deepEqual([layout.checks.length, layout.qr, layout.errors, layout.failures], [200, 16, [], []])
  const live = get('wing'),
    recovery = get('recovery')
  assert.equal(live.runs.length, 3)
  assert.deepEqual([live.errors, recovery.errors, recovery.feedback.frozenTicks], [[], [], 6])
  const { runs, errors, button } = get('audio')
  assert.ok(button.restored && button.persisted && button.mutedSamples === 47280)
  assert.deepEqual(errors, [])
  assert.deepEqual(
    runs.map(r => r.name),
    ['tear', 'clutch', 'perfect', 'reach', 'mute']
  )
  for (const row of runs) {
    assert.ok(row.clipped === 0 && row.truePeakDb <= -1)
    if (row.name === 'mute') {
      assert.ok(row.silentSamples === 179520 && row.switches === 8)
      assert.ok(row.hardCutStep > 0.02 && row.maxSwitchStep < 0.02)
    } else assert.ok(Math.abs(row.lufs + 23) <= 0.5 && row.knots === row.folds)
  }
  const a = get('samples'),
    b = get('pacing')
  assert.equal(a.cues.length, 30)
  assert.deepEqual(a.paired.ticks, [186, 342, 3338, 4170])
  assert.equal(hash(file(evidence + '/paired.png')), a.paired.sha256)
  assert.ok(a.cues.every(c => c.peak < 32 && c.mean < 1))
  assert.deepEqual(
    a.runs.map(run => run.id),
    ['M5', 'M6']
  )
  assert.equal(a.runs[1].build, get('capture').build)
  assert.equal(b.runs.length, 6)
  assert.deepEqual(b.edges, a.edges)
  for (const row of b.runs) {
    assert.equal(row.frames, 2160)
    assert.equal(row.build, a.runs.find(v => row.id.startsWith(v.id)).build)
    assert.deepEqual(row.scores, a.runs[0].scores)
    assert.deepEqual(row.errors, [])
  }
  result.checks.game = true
}
async function handoff() {
  const data = read(bundle)
  const files = unpack(bundle, data)
  const payload = { ...files }
  delete payload[sums]
  checked(files[sums], manifest(payload), 'Internal SHA-256 manifest')
  const sidecar = manifest({ [bundle]: data })
  checked(read(bundle + '.sha256'), sidecar, 'Handoff ZIP sidecar')
  checked(read(sums), Buffer.concat([files[sums], sidecar]), 'Outer manifest')
  for (const [name, bytes] of Object.entries(payload)) {
    checked(bytes, read(name), name)
    if (name.startsWith('docs/') || name === 'README.md')
      checked(bytes, handoffCopy(name, file(name)), 'Original ' + name)
  }
  result.checks.innerHashes = Object.keys(payload).length
  result.checks.outerHashes = Object.keys(payload).length + 1
  assert.equal(Object.keys(files).filter(k => k.startsWith('Gallery/')).length, 12)
  for (const lang of ['en', 'zh']) {
    const frames = Object.keys(files).filter(k => k.startsWith('docs/snapshots/M6/' + lang + '-'))
    assert.equal(frames.length, 15)
    assert.equal(new Set(frames.map(k => hash(files[k]))).size, 15)
  }
  for (const path of [
    'README.md',
    'docs/DEVPOST_SUBMISSION.md',
    'docs/SUBMISSION_GUIDE.md',
    'SKYLOOM_Submission.html'
  ]) {
    const doc = text(files[path])
    for (const phrase of [
      'Track 3',
      '$6,000',
      'GDC',
      '$2,000',
      '$1,000',
      'Best AI-Powered Workflow Story',
      '2027-02-04 07:00'
    ])
      assert.ok(doc.includes(phrase), path + ' ' + phrase)
  }
  markdown(files)
  inspection(files)
  assertGame()
  assertVideo(files)
  // Exercise the extracted handoff, including the local file CSP and
  // reduced-motion fallback. No parent workspace links can mask missing files.
  const unpacked = mkdtempSync(join(folder, 'handoff-'))
  for (const [name, bytes] of Object.entries(files)) {
    const dest = join(unpacked, name)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, bytes)
  }
  const report = await guide(unpacked)
  for (const k of report.links) assert.ok(files[k], k)
  result.checks.localLinks = report.links.length
  result.checks.guideViews = report.screens.length
}
const site = unpack(web, read(web))
const dist = siteFiles()
assert.deepEqual(Object.keys(site).sort(), Object.keys(dist).sort())
for (const key of Object.keys(dist)) checked(site[key], dist[key], key)
checked(read('SKYLOOM_Offline.html'), offline(dist), 'Standalone HTML')
assertSources(unpack(source, read(source)))
if (release) {
  const prior = json(evidence + '/deployment.json')
  const launcher = json(evidence + '/launcher.json')
  assert.ok(launcher.appTitleMatched && launcher.freshProfile)
  assert.deepEqual(launcher.controls, ['Hold to Draw Your Wing', 'Daily board'])
  assert.equal(launcher.build, hash(dist['index.html']))
  assert.equal(launcher.build, json(evidence + '/capture.json').build)
  assert.equal(hash(read(web)), prior.zip)
  assert.equal(hash(read('SKYLOOM_Offline.html')), prior.offline)
  await handoff()
}
const check = await deployment()
assert.deepEqual(check.errors, [])
assert.equal(check.runs.length, 3)
result.checks.deployment = check.runs.map(r => r.kind)
writeFileSync(join(folder, 'verification.json'), JSON.stringify(result, null, 2) + '\n')
console.log('PASS', JSON.stringify(result.checks))
