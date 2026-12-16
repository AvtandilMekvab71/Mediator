import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from '../frontend/node_modules/vite/dist/node/index.js'

const repo = new URL('../', import.meta.url)
const work = new URL('./work.local/', import.meta.url)
const shots = new URL('shots/', work)
const envPath = new URL('frontend/.env.local', repo)
await mkdir(shots, { recursive: true })
let originalEnv
try { originalEnv = await readFile(envPath) } catch (error) { if (error.code !== 'ENOENT') throw error }
let chain, browser, server, socket
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function rpc(method, params = []) {
  const response = await fetch('http://127.0.0.1:8545', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(1000) })
  return (await response.json()).result
}
try {
  let occupied = false
  try { await rpc('eth_chainId'); occupied = true } catch { /* Never reset an existing user's chain. */ }
  if (occupied) throw new Error('Stop the local chain before capturing. Port 8545 must be free.')
  chain = spawn(process.execPath, ['node_modules/hardhat/dist/src/cli.js', 'node', '--hostname', '127.0.0.1'], { cwd: fileURLToPath(new URL('contracts/', repo)), stdio: 'ignore', windowsHide: true })
  chain.on('error', error => console.error(error.message))
  let ready = false
  for (let i = 0; i < 120; i++) { try { if (await rpc('eth_chainId') === '0x7a69') { ready = true; break } } catch {} await pause(250) }
  if (!ready) throw new Error('Hardhat did not start.')
  const { deployLocal } = await import('../contracts/scripts/deploy-local.mjs')
  await deployLocal()
  server = await createServer({ root: fileURLToPath(new URL('frontend/', repo)), server: { host: '127.0.0.1', port: 5173, strictPort: true }, logLevel: 'error' })
  const api = await server.ssrLoadModule('/src/lib/demo.ts')
  await server.listen()
  const profile = fileURLToPath(new URL(`capture-profile-${Date.now()}/`, work))
  browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore', windowsHide: true })
  browser.on('error', error => console.error(error.message))
  let port
  for (let i = 0; i < 100; i++) { if (browser.exitCode !== null) throw new Error(`Browser exited ${browser.exitCode}`); try { port = Number((await readFile(`${profile}/DevToolsActivePort`, 'utf8')).split('\n')[0]); if (port) break } catch {} await pause(200) }
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5000) })).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const requests = new Map()
  socket.addEventListener('message', event => { const message = JSON.parse(event.data); const request = requests.get(message.id); if (request) { requests.delete(message.id); message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result) } })
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; requests.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  async function query(selector) { const { root } = await cdp('DOM.getDocument'); return (await cdp('DOM.querySelector', { nodeId: root.nodeId, selector })).nodeId }
  async function html(selector) { const nodeId = await query(selector); return nodeId ? (await cdp('DOM.getOuterHTML', { nodeId })).outerHTML : '' }
  async function waitFor(selector, text) { for (let i = 0; i < 100; i++) { if ((await html(selector)).includes(text)) return; await pause(150) } throw new Error(`Missing ${text} in ${selector}`) }
  async function click(selector) {
    const nodeId = await query(selector); assert.ok(nodeId, selector)
    await cdp('DOM.scrollIntoViewIfNeeded', { nodeId })
    const { model } = await cdp('DOM.getBoxModel', { nodeId }); const q = model.content
    const x = (q[0] + q[2]) / 2, y = (q[1] + q[5]) / 2
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  }
  async function shot(name, selector) {
    // Capture actual DOM panels at 2x pixel density without injecting or evaluating code.
    let clip
    if (selector) {
      const nodeId = await query(selector); assert.ok(nodeId, selector)
      const { model } = await cdp('DOM.getBoxModel', { nodeId })
      const q = model.border
      const { cssVisualViewport } = await cdp('Page.getLayoutMetrics')
      clip = { x: q[0] + cssVisualViewport.pageX, y: q[1] + cssVisualViewport.pageY, width: q[2] - q[0], height: q[5] - q[1], scale: 1 }
    }
    const result = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, ...(clip ? { clip } : {}) })
    await writeFile(new URL(`${name}.png`, shots), Buffer.from(result.data, 'base64'))
    console.log(`Captured ${name}`)
  }
  await cdp('Page.enable'); await cdp('DOM.enable')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 2, mobile: false })
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await cdp('Page.navigate', { url: 'http://127.0.0.1:5173' })
  await waitFor('.empty-state', 'Good deals')
  await cdp('DOM.focus', { nodeId: await query('#description') })
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 })
  await cdp('Input.insertText', { text: 'Handmade ceramic coffee set' })
  await pause(800)
  await shot('overview')
  await shot('create', '.create-panel')
  const snapshots = { initial: await api.snapshot() }
  const create = async (description, confirm = 172800) => { await api.createDeal('Buyer', '1', description, 3600, confirm); return (await api.snapshot()).deals.at(-1).id }
  const normal = await create('Handmade ceramic coffee set')
  await waitFor('.deal-card', 'Funded')
  snapshots.funded = await api.snapshot()
  await shot('funded', '.deal-card:first-child')
  await shot('balances-funded', '.roles')
  await click('.roles button:nth-child(3)')
  await waitFor('.deal-card', 'Mark as delivered')
  await shot('seller', '.deal-card:first-child')
  await api.markDelivered('Seller', normal)
  await click('.roles button:nth-child(2)')
  await waitFor('.deal-card', 'Confirm receipt')
  await shot('delivered', '.deal-card:first-child')
  await api.confirmReceipt('Buyer', normal)
  await waitFor('.deal-card:first-child .badge', 'Completed')
  snapshots.completed = await api.snapshot()
  await shot('completed', '.deal-card:first-child')
  await shot('balances-completed', '.roles')
  const silent = await create('Vintage camera, carefully packed', 7200)
  await api.markDelivered('Seller', silent)
  await click('.roles button:nth-child(4)')
  await waitFor('.deal-card:first-child', 'Waiting for the buyer')
  await shot('silent', '.deal-card:first-child')
  await api.skipTime(259200)
  await waitFor('.deal-card:first-child', 'Release payment')
  await shot('release', '.deal-card:first-child')
  await shot('time-tools', '.demo-tool')
  await api.release('Stranger', silent)
  await waitFor('.deal-card:first-child .badge', 'Completed')
  await shot('released', '.deal-card:first-child')
  const disputed = await create('Design commission: final handover')
  await api.markDelivered('Seller', disputed)
  await click('.roles button:nth-child(2)')
  await waitFor('.deal-card:first-child', 'Open dispute')
  await shot('dispute-buyer', '.deal-card:first-child')
  await api.openDispute('Buyer', disputed)
  await click('.roles button:nth-child(1)')
  await waitFor('.deal-card:first-child', 'Pay seller')
  await shot('arbiter', '.deal-card:first-child')
  await api.resolveDispute('Arbiter', disputed, false)
  await click('.roles button:nth-child(2)')
  await waitFor('.deal-card:first-child', 'Refunded')
  await shot('refunded', '.deal-card:first-child')
  await cdp('DOM.scrollIntoViewIfNeeded', { nodeId: await query('.site-header') })
  await shot('final-overview')
  snapshots.final = await api.snapshot()
  await writeFile(new URL('snapshots.json', work), JSON.stringify(snapshots, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2))
  console.log('Capture complete: real local transactions, all screenshots saved.')
} finally {
  if (socket) socket.close()
  if (browser) browser.kill()
  if (server) await server.close()
  if (chain) chain.kill()
  if (originalEnv !== undefined) await writeFile(envPath, originalEnv)
  else await rm(envPath, { force: true })
}
