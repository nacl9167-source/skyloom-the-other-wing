// Only allow source and runtime files required by this release. Keep per-user
// IDE state, the Git directory, caches and working notes out of every archive.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, lstatSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import assert from 'node:assert/strict'

export const out = resolve('deliverables')
// The public source root contains deliverables/Gallery. In the handoff
// the landing page and README already live inside that directory's parent.
export function handoffCopy(path, bytes) {
  if (path !== 'README.md' && path !== 'docs/DEVPOST_SUBMISSION.md') return bytes
  return Buffer.from(bytes.toString('utf8').replaceAll('deliverables/Gallery/', 'Gallery/'))
}
export const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export const file = name => {
  const stat = lstatSync(name)
  assert.ok(stat.isFile() && !stat.isSymbolicLink(), name)
  return readFileSync(name)
}
export function collect(root, allowed) {
  const files = []
  const visit = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = dir + '/' + entry.name
      if (entry.isSymbolicLink() || entry.name === 'node_modules' || entry.name === '.git') continue
      if (entry.isDirectory()) visit(name)
      else if (entry.isFile() && allowed.test(name)) files.push(name)
    }
  }
  visit(root)
  return files.sort()
}
export function write(name, bytes) {
  const path = join(out, name)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, bytes)
}
export function archive(name, files) {
  const entries = Object.entries(files).sort(([a], [b]) => a.localeCompare(b, 'en'))
  const objects = Object.fromEntries(
    entries.map(([key, bytes]) => {
      assert.ok(
        /^[.a-zA-Z0-9_/-]+$/.test(key) && !key.split('/').some(s => !s || s === '..' || s === '.'),
        key
      )
      assert.ok(bytes.length > 0, key)
      const level = /\.(gif|png|zip|webm|mp4)$/.test(key) ? 0 : 7
      return [key, [bytes, { level, mtime: new Date(2000, 0, 1) }]]
    })
  )
  write(name, zipSync(objects))
  const bytes = file(join(out, name))
  const check = unzipSync(bytes)
  assert.deepEqual(Object.keys(check).sort(), Object.keys(files).sort())
  for (const [path, original] of entries) assert.equal(hash(check[path]), hash(original), name + ' ' + path)
  console.log(name, entries.length, 'entries', bytes.length, 'bytes', hash(bytes))
  return bytes
}
export function siteFiles() {
  const site = { 'index.html': file('dist/index.html'), 'qr-license.txt': file('dist/qr-license.txt') }
  for (const path of readdirSync('dist/assets')) {
    assert.match(path, /^(bank[0-3]|index|wing)-[a-zA-Z0-9_-]+\.(png|svg|css|js)$/)
    site['assets/' + path] = file('dist/assets/' + path)
  }
  assert.equal(Object.keys(site).length, 9)
  return site
}
export function offline(site) {
  let html = site['index.html'].toString()
  const data = (name, mime) => 'data:' + mime + ';base64,' + site[name].toString('base64')
  html = html.replace(
    /href="\.\/(assets\/wing-[^"]+\.svg)"/,
    (_, name) => 'href="' + data(name, 'image/svg+xml') + '"'
  )
  html = html.replace(
    /<link rel="stylesheet" crossorigin href="\.\/(assets\/index-[^"]+\.css)">/,
    (_, name) => '<style>' + site[name].toString() + '</style>'
  )
  html = html.replace(
    /<script type="module" crossorigin src="\.\/(assets\/index-[^"]+\.js)"><\/script>/,
    (_, name) => {
      let js = site[name].toString()
      for (const path of Object.keys(site).filter(f => f.endsWith('.png'))) {
        const ref = '"' + path.split('/').at(-1) + '"'
        assert.ok(js.includes(ref), path)
        js = js.replaceAll(ref, () => JSON.stringify(data(path, 'image/png')))
      }
      return '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>'
    }
  )
  html = html.replace(
    '</head>',
    () => '<!--\n' + site['qr-license.txt'].toString().replaceAll('--', '- -') + '\n-->\n</head>'
  )
  assert.equal((html.match(/data:image\/png;base64,/g) ?? []).length, 4)
  assert.ok(!/(?:src|href)="\.\/assets\//.test(html))
  return Buffer.from(html)
}
export function manifest(files) {
  return Buffer.from(
    Object.keys(files)
      .sort()
      .map(path => hash(files[path]) + '  ' + path)
      .join('\n') + '\n'
  )
}
