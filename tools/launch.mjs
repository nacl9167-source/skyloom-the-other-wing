import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const verify = process.argv.includes('--check')
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const server = await preview({ preview: { host: '127.0.0.1', port: 4919, strictPort: false, open: false } })
const url = server.resolvedUrls.local[0]
console.log('SKYLOOM is running at ' + url)
if (verify) {
  try {
    const response = await fetch(url)
    if (!response.ok || !(await response.text()).includes('SKYLOOM')) throw Error('Preview check failed')
    console.log('Static build ready.')
  } finally {
    await server.close()
  }
} else {
  console.log('Press Ctrl+C to end this session.')
  if (existsSync(chrome)) {
    const profile = resolve('.tmp', 'booth')
    mkdirSync(profile, { recursive: true })
    const app = spawn(
      chrome,
      [
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-sync',
        '--disable-background-networking',
        '--user-data-dir=' + profile,
        '--app=' + url
      ],
      { stdio: 'ignore' }
    )
    app.on('error', () => console.log('Open ' + url + ' in your browser.'))
    app.unref()
  }
}
