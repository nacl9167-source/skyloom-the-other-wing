// Run the installed IDE on a byte-for-byte source snapshot. Never open a user's IDE profile.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ide = process.env.PYCHARM_HOME || 'D:\\Applications\\PyCharm'
const bat = join(ide, 'bin', 'inspect.bat')
const { name, version, buildNumber } = JSON.parse(readFileSync(join(ide, 'product-info.json')))
const label = process.argv[2] || Date.now().toString()
if (process.platform !== 'win32' || !/^[a-z0-9_-]+$/i.test(label))
  throw Error('Use Windows and a simple output label.')
const base = resolve('.tmp', 'pycharm6', label)
const project = join(base, 'skyloom')
const results = join(base, 'reports')
const profile = resolve('.idea/inspectionProfiles/SKYLOOM.xml')
const home = join(base, 'home')
const temp = join(base, 'temp')
mkdirSync(resolve('.tmp', 'pycharm6'), { recursive: true })
mkdirSync(base) // Do not mix old reports with a new run.
for (const path of [project, results, home, temp, join(home, 'app'), join(home, 'local')]) mkdirSync(path)
const files = [
  '.gitattributes',
  '.gitignore',
  '.prettierrc',
  'index.html',
  'LICENSE',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'Play-SKYLOOM.cmd',
  'README.md',
  ...(existsSync('SPEC.md') ? ['SPEC.md'] : []),
  ...[
    'src',
    'tests',
    'tools',
    'public',
    '.idea/runConfigurations',
    '.idea/inspectionProfiles',
    'docs'
  ].flatMap(dir => {
    const list = folder =>
      readdirSync(folder, { withFileTypes: true }).flatMap(e => {
        const path = join(folder, e.name)
        if (e.isDirectory())
          return dir === 'docs' || ['node_modules', 'fixtures'].includes(e.name) ? [] : list(path)
        if (!e.isFile() || e.name.startsWith('.')) return []
        if (dir === 'docs') return e.name.endsWith('.md') && e.name !== 'ITERATION_LOG.md' ? [path] : []
        return /\.(?:ts|mjs|css|svg|png|html|xml)$|^(?:package(?:-lock)?\.json|qr-license\.txt)$/.test(e.name)
          ? [path]
          : []
      })
    return list(dir)
  })
].sort()
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const sources = {}
for (const file of files) {
  mkdirSync(join(project, file, '..'), { recursive: true })
  cpSync(file, join(project, file))
  if (digest(file) !== digest(join(project, file))) throw Error('Snapshot mismatch ' + file)
  sources[file.replaceAll('\\', '/')] = digest(file)
}
const props = join(base, 'inspect.properties')
const vm = join(base, 'inspect.vmoptions')
const unix = p => p.replaceAll('\\', '/')
writeFileSync(
  props,
  ['system', 'config', 'log', 'plugins']
    .map(k => 'idea.' + k + '.path=' + unix(join(base, k)))
    .concat(
      'idea.updates.enabled=false',
      'idea.is.internal=false',
      'idea.config.import.enabled=false',
      'idea.fatal.error.notification=disabled'
    )
    .join('\n') + '\n'
)
writeFileSync(
  vm,
  [
    '-Djava.awt.headless=true',
    '-Duser.home=' + unix(home),
    '-Djava.io.tmpdir=' + unix(temp),
    '-Dfile.encoding=UTF-8',
    '-Xmx2048m'
  ].join('\n') + '\n'
)
const env = {
  ...process.env,
  PYCHARM_JDK: join(ide, 'jbr'),
  PYCHARM_PROPERTIES: props,
  PYCHARM_VM_OPTIONS: vm,
  USERPROFILE: home,
  APPDATA: join(home, 'app'),
  LOCALAPPDATA: join(home, 'local'),
  TMP: temp,
  TEMP: temp,
  TMPDIR: temp
}
const args = [bat, project, profile, results, '-v2']
if (args.some(s => /[&%^!<>|"]/.test(s))) throw Error('Use plain project / IDE paths.')
console.log(name, version, buildNumber, files.length, 'files', base)
const start = Date.now()
const run = spawnSync(
  process.env.ComSpec,
  ['/d', '/s', '/c', '"' + args.map(s => '"' + s + '"').join(' ') + '"'],
  {
    cwd: project,
    env,
    windowsHide: true,
    windowsVerbatimArguments: true,
    encoding: 'utf8',
    timeout: 600000,
    maxBuffer: 16 * 1024 * 1024
  }
)
const log = (run.stdout || '') + (run.stderr || '')
writeFileSync(join(base, 'console.txt'), log)
const reports = readdirSync(results)
const meta = {
  name,
  version,
  buildNumber,
  command: args,
  exit: run.status,
  ms: Date.now() - start,
  profile: digest(profile),
  sources,
  reports
}
writeFileSync(join(base, 'run.json'), JSON.stringify(meta, null, 2))
console.log('Exit', run.status, 'ms', meta.ms, 'reports', reports.length)
if (run.error) throw run.error
if (run.status !== 0 || !reports.length) process.exitCode = 1
