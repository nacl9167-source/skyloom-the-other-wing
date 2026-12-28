import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  file,
  out,
  write,
  hash,
  collect,
  archive,
  siteFiles,
  offline,
  manifest,
  handoffCopy
} from './distribution.mjs'
import { reference } from '../tests/wing-baselines.mjs'
import { loops } from './loop-plan.mjs'

const web = 'SKYLOOM_Web.zip',
  sourceName = 'SKYLOOM_Source.zip',
  bundle = 'SKYLOOM_Submission.zip'
const site = siteFiles()
const full = { [web]: archive(web, site) }
const publish = (path, bytes) => {
  write(path, bytes)
  full[path] = bytes
}
publish('SKYLOOM_Offline.html', offline(site))
if (process.argv.includes('--web')) process.exit(0)

const proof = 'docs/jetbrains-inspection/M6'
const evidence = 'docs/evidence/M6'
const inspections = ['docs/jetbrains-inspection/M5', proof]
const publicDocs = [
  'docs/AI_SHOWCASE.md',
  'docs/VERIFICATION_M6.md',
  evidence + '/paired.png',
  ...[
    'fairness',
    'recovery',
    'booth',
    'wing',
    'audio',
    'layout',
    'launcher',
    'capture',
    'samples',
    'pacing',
    'loops',
    'video',
    'screening',
    'playback-attempts',
    'deployment'
  ].map(n => evidence + '/' + n + '.json'),
  proof + '/REPORT.md',
  ...inspections.flatMap(dir => collect(dir, /\/(?:run\.json|[a-zA-Z0-9_]+\.xml)$/))
]
const privateDocs = [
  'docs/SUBMISSION_GUIDE.md',
  'docs/DEVPOST_SUBMISSION.md',
  'docs/JETBRAINS_5_MIN.md',
  ...inspections.flatMap(dir => collect(dir, /\/(?:console\.txt|\.descriptions\.xml|SHA256SUMS\.txt)$/))
]
const sourcePaths = [
  '.gitattributes',
  '.gitignore',
  '.prettierrc',
  'LICENSE',
  'README.md',
  'index.html',
  'package.json',
  'package-lock.json',
  'Play-SKYLOOM.cmd',
  'tsconfig.json',
  'vite.config.ts',
  'public/qr-license.txt',
  'tools/media/package.json',
  'tools/media/package-lock.json',
  ...collect('.idea/inspectionProfiles', /\/SKYLOOM\.xml$/),
  ...collect('.idea/runConfigurations', /\/[A-Za-z_]+\.xml$/),
  ...collect('src', /^src\/(?:[\w-]+\.(?:css|ts|svg)|sky\/bank[0-3]\.png)$/),
  ...collect('tests', /^tests\/[\w.-]+\.(?:ts|mjs)$/),
  ...collect('tools', /^tools\/[\w.-]+\.(?:html|mjs)$/),
  ...publicDocs,
  ...loops.map(({ file }) => 'deliverables/Gallery/' + file)
]
const snapshot = name => 'docs/snapshots/M6/' + name + '.png'
for (const id of ['en-aligned', 'en-symmetry', 'en-clutch', 'en-finale', 'en-result', 'en-live'])
  sourcePaths.push(snapshot(id))
const source = Object.fromEntries(sourcePaths.map(path => [path, file(path)]))
for (const id of ['m4', 'c']) source['tests/fixtures/' + id + '.zip'] = reference(id).archive
for (const name of [
  'stitch',
  'butterfly',
  'wing-light',
  'wing-scene',
  'guidance',
  'trials',
  'sound',
  'poster'
])
  assert.ok(source['src/' + name + '.ts'], name)
full[sourceName] = archive(sourceName, source)
if (process.argv.includes('--public') || !existsSync('docs/SUBMISSION_GUIDE.md')) process.exit(0)

const { submissionPage } = await import('./submission-page.mjs')
submissionPage(process.cwd())
for (const suffix of [
  'Demo.mp4',
  'Demo.webm',
  'Demo.srt',
  'Cover.png',
  'Devpost.png',
  'Poster.png',
  'Submission.html'
]) {
  const name = 'SKYLOOM_' + suffix
  full[name] = file(join(out, name))
}
const capture = JSON.parse(file(evidence + '/capture.json'))
const video = JSON.parse(file(evidence + '/video.json'))
const screening = JSON.parse(file(evidence + '/screening.json'))
assert.equal(screening.guide, hash(full['SKYLOOM_Submission.html']), 'Recheck the offline player')
assert.ok(capture.complete && !capture.rehearsal && capture.frames === 5550)
assert.equal(capture.build, hash(site['index.html']))
assert.equal(capture.poster, hash(full['SKYLOOM_Poster.png']))
for (const [name, digest] of Object.entries(video.files)) assert.equal(hash(full[name]), digest, name)
for (const path of [...publicDocs, ...privateDocs]) publish(path, handoffCopy(path, file(path)))
for (const lang of ['en', 'zh']) {
  for (const name of [
    'home',
    'aligned',
    'symmetry',
    'clutch',
    'finale',
    'result',
    'board',
    'live',
    'operator',
    'trials',
    'qr-card',
    'qr-challenge',
    'phone-home',
    'phone-saved',
    'phone-result'
  ]) {
    const path = snapshot(lang + '-' + name)
    publish(path, file(path))
  }
}
const gallery = ['home', 'aligned', 'symmetry', 'clutch', 'finale', 'result', 'board', 'live', 'phone-saved']
for (const [i, name] of gallery.entries()) {
  const bytes = full[snapshot('en-' + name)]
  assert.ok(bytes.length < 5000000)
  publish('Gallery/' + String(i + 1).padStart(2, '0') + '-' + name + '.png', bytes)
}
for (const spec of loops) {
  const key = 'Gallery/' + spec.file
  publish(key, source['deliverables/' + key])
}
publish('README.md', handoffCopy('README.md', file('README.md')))
full['SHA256SUMS.txt'] = manifest(full)
const packed = archive(bundle, full)
const sidecar = manifest({ [bundle]: packed })
write(bundle + '.sha256', sidecar)
write('SHA256SUMS.txt', Buffer.concat([full['SHA256SUMS.txt'], sidecar]))
console.log('External manifest also authenticates the complete handoff ZIP.')
