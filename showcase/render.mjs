import { createServer } from 'node:http'
import { createWriteStream } from 'node:fs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const base = new URL('./', import.meta.url)
const work = new URL('work.local/', base)
const output = new URL('output/', base)
await mkdir(output, { recursive: true })
await mkdir(new URL('previews/', work), { recursive: true })
const preview = process.argv.includes('--preview')
let browser, completed = false, failure
const json = (res, value) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)) }
const readBody = async request => { let value = ''; for await (const chunk of request) value += chunk; return value }
const staticFiles = new Map([
  ['/', [new URL('renderer.html', base), 'text/html']],
  ['/renderer.js', [new URL('renderer.js', base), 'text/javascript']],
  ['/story.js', [new URL('story.js', base), 'text/javascript']],
  ['/voiceover.mp3', [new URL('voiceover.mp3', work), 'audio/mpeg']],
  ['/logo.jpeg', [new URL('../frontend/public/mediator-logo.jpeg', base), 'image/jpeg']],
  ['/snapshots.json', [new URL('snapshots.json', work), 'application/json']],
])
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://127.0.0.1').pathname
    if (request.method === 'POST' && path === '/progress') {
      const data = JSON.parse(await readBody(request)); console.log(data.message || data.state)
      if (data.state === 'done' || data.state === 'preview') {
        completed = true
        await writeFile(new URL(preview ? 'preview-metadata.json' : 'metadata.json', output), JSON.stringify(data.metadata || data, null, 2))
      }
      if (data.state === 'error') { failure = data.message; completed = true }
      json(response, { ok: true }); return
    }
    if (request.method === 'POST' && path === '/output') {
      const ext = String(request.headers['content-type']).startsWith('video/mp4') ? 'mp4' : 'webm'
      const filename = `Mediator_Showcase_1080p.${ext}`
      await pipeline(request, createWriteStream(new URL(filename, output)))
      json(response, { filename }); return
    }
    if (request.method === 'POST' && path === '/subtitles') {
      await writeFile(new URL('Mediator_Showcase.srt', output), await readBody(request)); response.end('OK'); return
    }
    if (request.method === 'POST' && /^\/preview\/[a-z0-9.-]+\.png$/.test(path)) {
      await pipeline(request, createWriteStream(new URL(`previews/${path.split('/').at(-1)}`, work))); response.end('OK'); return
    }
    if (request.method !== 'GET') { response.writeHead(405); response.end(); return }
    if (/^\/shots\/[a-z-]+\.png$/.test(path)) {
      response.setHeader('Content-Type', 'image/png'); response.end(await readFile(new URL(`shots/${path.split('/').at(-1)}`, work))); return
    }
    if (staticFiles.has(path)) {
      const [file, type] = staticFiles.get(path); response.setHeader('Content-Type', type); response.end(await readFile(file)); return
    }
    response.writeHead(404); response.end()
  } catch (error) { console.error(error.message); if (!response.headersSent) response.writeHead(500); response.end('Render server error') }
})
await new Promise(resolve => server.listen(8765, '127.0.0.1', resolve))
const profile = fileURLToPath(new URL(`render-profile-${Date.now()}/`, work))
browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  `--user-data-dir=${profile}`, '--window-size=1920,1080', `http://127.0.0.1:8765/${preview ? '?preview=1' : ''}`,
], { windowsHide: true, stdio: 'ignore' })
browser.on('error', error => { failure = error.message; completed = true })
browser.on('exit', code => { if (!completed) { failure = `Browser exited before rendering: ${code}`; completed = true } })
const started = Date.now()
try {
  while (!completed && Date.now() - started < 240000) await new Promise(resolve => setTimeout(resolve, 500))
  if (!completed) throw new Error('Rendering timed out.')
  if (failure) throw new Error(failure)
  console.log(`Finished. Files: ${fileURLToPath(output)}`)
} finally {
  browser.kill()
  await new Promise(resolve => server.close(resolve))
}
