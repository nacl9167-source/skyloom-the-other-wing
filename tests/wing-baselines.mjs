// Local work uses the original Git objects. The public Source ZIP includes
// just their test inputs, so the same comparison works without Git history.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'

export const revisions = {
  m4: 'f5581c4ce4d592cec5d2891fabd33b931c4663c4',
  c: 'bf1442c7d23c73d8ac44c3cbb80d78cda27541c4'
}
const fingerprints = {
  m4: '3b511b062eb0cbd3fd88d01c424b81ed39bc485f60ac79ece5f41ab29c5b4ccb',
  c: '89b51909a096ca71ae3064cf6ecd86f76dc99996815238faf2d084ed0d0b7fa5'
}

export function reference(which) {
  const hash = revisions[which]
  assert.ok(hash)
  const fixture = 'tests/fixtures/' + which + '.zip'
  let archive
  if (existsSync(fixture)) archive = readFileSync(fixture)
  else {
    if (which === 'm4') {
      const tag = execFileSync('git', ['rev-parse', 'm4-skyloom-playability^{}'], { encoding: 'utf8' }).trim()
      assert.equal(tag, hash, 'M4 reference changed')
    }
    archive = execFileSync(
      'git',
      ['archive', '--format=zip', hash, 'src', 'public', 'package.json', 'index.html', 'vite.config.ts'],
      { maxBuffer: 8 * 1024 * 1024 }
    )
  }
  const files = unzipSync(archive)
  const digest = createHash('sha256')
  for (const k of Object.keys(files).sort()) {
    if (!k.endsWith('/')) digest.update(k + '\0').update(files[k])
  }
  assert.equal(digest.digest('hex'), fingerprints[which], 'Changed reference ' + which)
  return { archive, files, hash }
}
export function baseline(which) {
  const { files, hash } = reference(which)
  const root = resolve('.tmp', 'reference-' + hash)
  for (const [path, bytes] of Object.entries(files)) {
    if (path.endsWith('/')) continue
    const dest = resolve(root, path)
    assert.ok(dest.startsWith(root + sep))
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, bytes)
  }
  return { root, load: name => import(pathToFileURL(resolve(root, 'src', name + '.ts')).href) }
}
export async function historicalBuild() {
  const { build } = await import('vite')
  const { root } = baseline('m4')
  const result = await build({ root, base: './', logLevel: 'error' })
  const output = Array.isArray(result) ? result.flatMap(r => r.output) : result.output
  const files = Object.fromEntries(
    output.map(o => [o.fileName, readFileSync(resolve(root, 'dist', o.fileName))])
  )
  files['qr-license.txt'] = readFileSync(resolve(root, 'dist/qr-license.txt'))
  return { root, files }
}
