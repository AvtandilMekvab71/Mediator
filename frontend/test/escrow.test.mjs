import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const contract = '0x0000000000000000000000000000000000000011'
const buyer = '0x0000000000000000000000000000000000000022'
const seller = '0x0000000000000000000000000000000000000033'
const zero = '0x0000000000000000000000000000000000000000'

// Vite loads the real TS modules and substitutes only these public test values.
// No test performs HTTP requests or needs a deployed contract.
async function load(address = contract, block = '100', rpc = '') {
  const server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), configFile: false,
    envFile: false, logLevel: 'silent', server: { middlewareMode: true },
    define: {
      'import.meta.env.VITE_ESCROW_ADDRESS': JSON.stringify(address),
      'import.meta.env.VITE_ESCROW_DEPLOY_BLOCK': JSON.stringify(block),
      'import.meta.env.VITE_SEPOLIA_RPC_URL': JSON.stringify(rpc),
    },
  })
  try {
    const api = await server.ssrLoadModule('/src/lib/escrow.ts')
    const { publicClient } = await server.ssrLoadModule('/src/lib/client.ts')
    const config = await server.ssrLoadModule('/src/config.ts')
    return { server, api, publicClient, config }
  } catch (error) {
    await server.close()
    throw error
  }
}

describe('Configuration without network access', () => {
  for (const [name, address, block, rpc, message] of [
    ['missing address', '', '', '', /address has to be configured/],
    ['invalid address', 'invalid', '100', '', /valid, nonzero/],
    ['zero address', zero, '100', '', /valid, nonzero/],
    ['missing deploy block', contract, '', '', /DEPLOY_BLOCK/],
    ['fractional deploy block', contract, '1.5', '', /DEPLOY_BLOCK/],
    ['negative deploy block', contract, '-1', '', /DEPLOY_BLOCK/],
    ['invalid RPC URL', contract, '100', 'file:///test', /public HTTP/],
  ]) {
    it(`reports ${name} before making RPC requests`, async () => {
      const f = await load(address, block, rpc)
      try {
        f.publicClient.getChainId = () => { throw new Error('Unexpected RPC request') }
        await assert.rejects(f.api.getDealCount(), message)
      } finally { await f.server.close() }
    })
  }
})

describe('Typed reads and chunked buyer/seller discovery', () => {
  let f
  const tuple = (status = 0) => [buyer, seller, 1500000000000000000n, 1700000000n, 1700000100n, status, 'Test parcel']
  before(async () => { f = await load() })
  after(async () => { await f.server.close() })
  beforeEach(() => {
    f.publicClient.getChainId = async () => 11155111
    f.publicClient.getBlockNumber = async () => 4500n
    f.publicClient.readContract = async () => tuple()
    f.publicClient.getContractEvents = async () => []
  })

  it('fixes the chain to Sepolia and defaults the optional RPC', () => {
    assert.equal(f.publicClient.chain.id, 11155111)
    assert.equal(f.config.sepoliaRpcUrl, undefined)
    assert.equal(f.publicClient.transport.url, f.config.chain.rpcUrls.default.http[0])
  })

  it('reads the deal count using the generated ABI', async () => {
    f.publicClient.readContract = async request => {
      assert.equal(request.functionName, 'dealCount')
      assert.equal(request.address, contract)
      assert.ok(request.abi.some(entry => entry.name === 'dealCount'))
      return 9n
    }
    assert.equal(await f.api.getDealCount(), 9n)
  })

  for (const [index, status] of ['Funded', 'Delivered', 'Disputed', 'Completed', 'Refunded'].entries()) {
    it(`formats a ${status} deal with ETH and Date objects`, async () => {
      f.publicClient.readContract = async request => {
        assert.equal(request.functionName, 'deals')
        assert.deepEqual(request.args, [7n])
        return tuple(index)
      }
      assert.deepEqual(await f.api.getDeal(7n), {
        id: 7n, buyer, seller, amount: '1.5', description: 'Test parcel', status,
        deliveryDeadline: new Date(1700000000000), confirmDeadline: new Date(1700000100000),
      })
    })
  }

  it('rejects a missing deal and invalid uint256 IDs', async () => {
    f.publicClient.readContract = async () => [zero, zero, 0n, 0n, 0n, 0, '']
    await assert.rejects(f.api.getDeal(3n), /does not exist/)
    for (const id of [0n, -1n, 2n ** 256n]) {
      await assert.rejects(f.api.getDeal(id), /valid positive deal ID/)
    }
  })

  it('rejects a custom RPC serving the wrong chain', async () => {
    f.publicClient.getChainId = async () => 1
    await assert.rejects(f.api.getDealCount(), /not connected to Sepolia/)
  })

  it('rejects dates the browser cannot represent', async () => {
    const deal = tuple()
    deal[3] = 8640000000001n
    f.publicClient.readContract = async () => deal
    await assert.rejects(f.api.getDeal(1n), /deadline outside the range/)
  })

  it('queries both indexed roles in inclusive, contiguous chunks and deduplicates IDs', async () => {
    const ranges = []
    const reads = []
    f.publicClient.getContractEvents = async request => {
      assert.equal(request.address, contract)
      assert.equal(request.eventName, 'DealCreated')
      assert.equal(request.strict, true)
      ranges.push([request.fromBlock, request.toBlock, request.args])
      return (request.args.buyer ? [3n, 1n] : [2n, 3n]).map(dealId => ({ args: { dealId } }))
    }
    f.publicClient.readContract = async request => { reads.push(request.args[0]); return tuple() }
    assert.deepEqual((await f.api.getDealsForAddress(buyer)).map(deal => deal.id), [1n, 2n, 3n])
    assert.deepEqual(reads, [1n, 2n, 3n])
    assert.deepEqual(ranges, [
      [100n, 2099n, { buyer }], [100n, 2099n, { seller: buyer }],
      [2100n, 4099n, { buyer }], [2100n, 4099n, { seller: buyer }],
      [4100n, 4500n, { buyer }], [4100n, 4500n, { seller: buyer }],
    ])
  })

  it('shrinks rejected ranges and covers every block without gaps', async () => {
    const successful = []
    let rejected = 0
    f.publicClient.getBlockNumber = async () => 1200n
    f.publicClient.getContractEvents = async request => {
      if (request.toBlock - request.fromBlock + 1n > 300n) {
        rejected++
        throw new Error('block range too wide')
      }
      if (request.args.buyer) successful.push([request.fromBlock, request.toBlock])
      return []
    }
    assert.deepEqual(await f.api.getDealsForAddress(buyer), [])
    assert.ok(rejected > 0)
    assert.equal(successful[0][0], 100n)
    assert.equal(successful.at(-1)[1], 1200n)
    for (let i = 1; i < successful.length; i++) {
      assert.equal(successful[i][0], successful[i - 1][1] + 1n)
    }
  })

  it('surfaces a persistent single-block limit error', async () => {
    f.publicClient.getBlockNumber = async () => 100n
    let requests = 0
    f.publicClient.getContractEvents = async () => { requests++; throw new Error('block range limit') }
    await assert.rejects(f.api.getDealsForAddress(buyer), /block range limit/)
    assert.equal(requests, 2)
  })

  it('surfaces unrelated provider errors without retrying smaller ranges', async () => {
    let requests = 0
    f.publicClient.getContractEvents = async () => { requests++; throw new Error('Unauthorized RPC') }
    await assert.rejects(f.api.getDealsForAddress(buyer), /Unauthorized RPC/)
    assert.equal(requests, 2)
  })

  it('returns no deals without querying logs when deployment is after the latest block', async () => {
    f.publicClient.getBlockNumber = async () => 99n
    f.publicClient.getContractEvents = async () => { throw new Error('Unexpected log request') }
    assert.deepEqual(await f.api.getDealsForAddress(buyer), [])
  })
})
