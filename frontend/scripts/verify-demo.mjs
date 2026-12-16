import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = new URL('../../', import.meta.url)
const contracts = fileURLToPath(new URL('contracts/', root))
const envPath = new URL('frontend/.env.local', root)
let originalEnv
try { originalEnv = await readFile(envPath) } catch (error) { if (error.code !== 'ENOENT') throw error }
let child
let server
let log = ''
const rpc = 'http://127.0.0.1:8545'
async function request(method, params = []) {
  const response = await fetch(rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(1000) })
  return response.json()
}
try {
  let occupied = false
  try { await request('eth_chainId'); occupied = true } catch { /* A fresh isolated node is required. */ }
  if (occupied) throw new Error('Port 8545 already has a node. Stop it before demo:verify; verification never resets an existing node.')
  child = spawn(process.execPath, ['node_modules/hardhat/dist/src/cli.js', 'node', '--hostname', '127.0.0.1'], { cwd: contracts, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  child.stdout.on('data', chunk => { log = (log + chunk).slice(-6000) })
  child.stderr.on('data', chunk => { log = (log + chunk).slice(-6000) })
  child.on('error', error => { log += error.message })
  let ready = false
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) throw new Error(`Hardhat exited: ${log}`)
    try { if ((await request('eth_chainId')).result === '0x7a69') { ready = true; break } } catch { /* Wait for startup. */ }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  if (!ready) throw new Error(`Hardhat did not start: ${log}`)
  const { deployLocal } = await import('../../contracts/scripts/deploy-local.mjs')
  await deployLocal()
  server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, server: { host: '127.0.0.1', middlewareMode: true }, logLevel: 'error' })
  const api = await server.ssrLoadModule('/src/lib/demo.ts')
  const fresh = async () => (await api.snapshot()).deals.at(-1)
  const create = async description => {
    await api.createDeal('Buyer', '1', description, 3600, 7200)
    return (await fresh()).id
  }
  const initial = await api.snapshot()
  assert.equal(initial.chainId, 31337)
  const normal = await create('Normal delivery')
  await assert.rejects(api.markDelivered('Stranger', normal), /cannot perform/)
  await assert.rejects(api.claimRefund('Buyer', normal), /deadline has not arrived/)
  await api.markDelivered('Seller', normal)
  await api.confirmReceipt('Buyer', normal)
  assert.equal((await fresh()).status, 'Completed')
  await assert.rejects(api.confirmReceipt('Buyer', normal), /required state/)
  const silent = await create('Silent buyer')
  await api.markDelivered('Seller', silent)
  await api.skipTime(86400)
  await assert.rejects(api.openDispute('Buyer', silent), /deadline has passed/)
  await api.release('Stranger', silent)
  assert.equal((await fresh()).status, 'Completed')
  const dispute = await create('Arbiter pays seller')
  await api.markDelivered('Seller', dispute)
  await api.openDispute('Buyer', dispute)
  await api.skipTime(259200)
  await api.resolveDispute('Arbiter', dispute, true)
  assert.equal((await fresh()).status, 'Completed')
  const refund = await create('Arbiter refunds buyer')
  await api.markDelivered('Seller', refund)
  await api.openDispute('Buyer', refund)
  await api.resolveDispute('Arbiter', refund, false)
  assert.equal((await fresh()).status, 'Refunded')
  const missed = await create('Missed delivery')
  await api.skipTime(3600)
  await api.claimRefund('Buyer', missed)
  assert.equal((await fresh()).status, 'Refunded')
  const final = await api.snapshot()
  assert.ok(Number(final.balances[2]) > Number(initial.balances[2]) + 2.9, 'Seller received three full payments minus gas')
  const address = (await readFile(envPath, 'utf8')).match(/VITE_ESCROW_ADDRESS=(.*)/)[1].trim()
  assert.equal(await api.demoClient.getBalance({ address }), 0n, 'All escrow funds settled')
  const realGetChainId = api.demoClient.getChainId
  api.demoClient.getChainId = async () => 1
  await assert.rejects(api.release('Stranger', silent), /31337/)
  await assert.rejects(api.skipTime(3600), /31337/)
  api.demoClient.getChainId = realGetChainId
  console.log('PASS: all five payout routes, balances, custom errors, double-payment rejection, chain-time skips, and wrong-chain guards through the UI helpers.')
} finally {
  if (server) await server.close()
  if (child && child.exitCode === null) {
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
  if (originalEnv !== undefined) await writeFile(envPath, originalEnv)
  else await rm(envPath, { force: true })
}
