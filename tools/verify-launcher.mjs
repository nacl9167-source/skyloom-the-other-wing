// Windows smoke check of the real .cmd, with a new Chrome app profile and
// a copy of just the runtime sources. Only inspect the window for that profile.
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { file, hash } from './distribution.mjs'

assert.equal(process.platform, 'win32')
const base = resolve('.tmp/m6-launch')
mkdirSync(base, { recursive: true })
const root = mkdtempSync(join(base, 'app-'))
for (const key of [
  'src',
  'public',
  'package.json',
  'package-lock.json',
  'vite.config.ts',
  'index.html',
  'tsconfig.json',
  'tools/launch.mjs',
  'Play-SKYLOOM.cmd'
])
  cpSync(key, join(root, key), { recursive: true })
symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction')
assert.ok(!existsSync(join(root, '.tmp/booth')))
const options = { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
const app = spawn(process.env.ComSpec, ['/d', '/c', 'Play-SKYLOOM.cmd'], options)
const inspect = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$dir = (Get-Location).Path
$marker = Split-Path -Leaf $dir
$profile = Join-Path $dir '.tmp\booth'
$limit = [DateTime]::UtcNow.AddSeconds(65)
$labels = @('Hold to Draw Your Wing','Daily board')
while ([DateTime]::UtcNow -lt $limit) {
  $items = Get-CimInstance -ClassName Win32_Process -Filter "Name='chrome.exe' AND CommandLine LIKE '%$marker%'"
  foreach ($item in $items) {
    if (!$item.CommandLine.Contains($profile) -or !$item.CommandLine.Contains('--app=http://127.0.0.1:')) { continue }
    $process = [Diagnostics.Process]::GetProcessById($item.ProcessId)
    $handle = $process.MainWindowHandle
    if ($handle -eq 0) { continue }
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
    if (!$window.Current.Name.Contains('SKYLOOM')) { continue }
    $found = @()
    foreach ($label in $labels) {
      $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $label)
      if ($window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)) { $found += $label }
    }
    if ($found.Count -eq $labels.Count) {
      $null = $process.CloseMainWindow()
      ConvertTo-Json -Compress -InputObject $found
      exit 0
    }
  }
  Start-Sleep -Milliseconds 500
}
throw 'Could not verify the two launch controls on the isolated Chrome process'
`
let output = ''
try {
  const url = await new Promise((done, reject) => {
    const timeout = setTimeout(() => reject(Error('Preview startup timeout')), 90000)
    app.stdout.on('data', bytes => {
      output += bytes.toString()
      const hit = output.match(/SKYLOOM is running at (http:\/\/127\.0\.0\.1:\d+\/)/)
      if (hit) {
        clearTimeout(timeout)
        done(hit[1])
      }
    })
    app.stderr.on('data', b => (output += b.toString()))
    app.on('error', reject)
    app.on('exit', code => {
      clearTimeout(timeout)
      reject(Error('Launcher exited early ' + code))
    })
  })
  const response = await fetch(url)
  assert.ok(response.ok)
  const build = hash(Buffer.from(await response.arrayBuffer()))
  assert.equal(build, hash(file('dist/index.html')))
  const probe = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', inspect], {
    ...options,
    encoding: 'utf8',
    timeout: 80000
  })
  if (probe.status !== 0) throw probe.error ?? Error(probe.stderr.slice(-800))
  const controls = JSON.parse(probe.stdout)
  assert.deepEqual(controls, ['Hold to Draw Your Wing', 'Daily board'])
  assert.ok(existsSync(join(root, '.tmp/booth')))
  const report = {
    mode: 'Play-SKYLOOM.cmd',
    appTitleMatched: true,
    controls,
    build,
    freshProfile: true,
    method:
      'Windows UI Automation by isolated Chrome profile, app title, two named elements and loopback response hash. Local source copy with existing dependencies.'
  }
  writeFileSync(join(base, 'launcher.json'), JSON.stringify(report, null, 2) + '\n')
  console.log('Isolated app and page verified', build)
} finally {
  writeFileSync(join(root, 'launch.log'), output)
  if (app.pid && app.exitCode === null)
    spawnSync('taskkill.exe', ['/PID', String(app.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
}
