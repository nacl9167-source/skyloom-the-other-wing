import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { file, hash, manifest } from './distribution.mjs'

export function checkInspection(records) {
  const run = JSON.parse(Buffer.from(records['run.json']).toString())
  const consoleText = Buffer.from(records['console.txt']).toString()
  assert.equal(run.exit, 0)
  assert.equal(run.name, 'PyCharm')
  assert.equal(run.command[0], 'D:\\Applications\\PyCharm\\bin\\inspect.bat')
  assert.ok(run.command[1].includes('\\.tmp\\pycharm6\\'))
  assert.equal(run.profile, hash(file('.idea/inspectionProfiles/SKYLOOM.xml')))
  assert.ok(consoleText.includes("Inspecting with the 'SKYLOOM' profile"))
  const business = Object.keys(run.sources)
    .filter(p => /^src\/[^/]+\.ts$/.test(p))
    .map(p => p.slice(4))
  assert.ok(business.length >= 27)
  const missing = business.filter(name => !consoleText.includes('src\\' + name))
  assert.deepEqual(missing, [], 'Incomplete TypeScript analysis')
  const sourceIssues = []
  let total = 0
  for (const xml of run.reports) {
    if (xml === '.descriptions.xml') continue
    const body = Buffer.from(records['reports/' + xml]).toString()
    assert.match(body, /<problems\b/)
    const issues = [...body.matchAll(/<problem(?:\s[^>]*)?>([\s\S]*?)<\/problem>/g)]
    assert.equal(issues.length, body.match(/<problem(?:\s|>)/g)?.length ?? 0, xml)
    total += issues.length
    for (const [, problem] of issues) {
      const path = problem.match(/<file>(.*?)<\/file>/)?.[1]?.replaceAll('\\', '/')
      if (path && /\/src\/.*\.ts$/i.test(path))
        sourceIssues.push({
          name: path.split('/').at(-1),
          line: problem.match(/<line>(\d+)<\/line>/)?.[1],
          rule: xml
        })
    }
  }
  assert.ok(total > 0)
  return {
    product: run.name,
    version: run.version,
    build: run.buildNumber,
    inputs: Object.keys(run.sources).length,
    reports: run.reports.length,
    business: business.length,
    total,
    sourceIssues
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const label = process.argv[2]
  assert.match(label, /^[a-z0-9_-]+$/i)
  const base = join('.tmp', 'pycharm6', label)
  const run = JSON.parse(file(join(base, 'run.json')))
  const paths = ['run.json', 'console.txt', ...run.reports.map(f => 'reports/' + f)]
  const records = Object.fromEntries(paths.map(key => [key, file(join(base, key))]))
  const summary = checkInspection(records)
  console.log(JSON.stringify(summary))
  const before = process.argv.includes('--before')
  if (!before) assert.deepEqual(summary.sourceIssues, [])
  if (process.argv.includes('--archive')) {
    if (!before)
      for (const [key, fingerprint] of Object.entries(run.sources))
        assert.equal(hash(file(key)), fingerprint, key)
    const target = join('docs', 'jetbrains-inspection', 'M6', before ? 'before' : 'after')
    mkdirSync(join(target, 'reports'), { recursive: true })
    for (const [key, bytes] of Object.entries(records)) writeFileSync(join(target, key), bytes)
    writeFileSync(join(target, 'SHA256SUMS.txt'), manifest(records))
  }
}
