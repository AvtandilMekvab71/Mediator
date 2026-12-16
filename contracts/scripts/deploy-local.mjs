import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createPublicClient, createWalletClient, http } from 'viem'
import { hardhat } from 'viem/chains'

export async function deployLocal() {
  const rpc = 'http://127.0.0.1:8545'
  const client = createPublicClient({ chain: hardhat, transport: http(rpc) })
  if (await client.getChainId() !== 31337) throw new Error('Deployment requires local chain 31337.')
  // Hardhat public test accounts are worthless; use the node's unlocked accounts, no keys.
  const wallet = createWalletClient({ chain: hardhat, transport: http(rpc) })
  const [arbiter] = await wallet.getAddresses()
  if (!arbiter) throw new Error('Start the local Hardhat node first.')
  const artifact = JSON.parse(await readFile(new URL('../artifacts/Escrow.sol/Escrow.json', import.meta.url), 'utf8'))
  const hash = await wallet.deployContract({ account: arbiter, abi: artifact.abi, bytecode: artifact.bytecode, args: [arbiter] })
  const receipt = await client.waitForTransactionReceipt({ hash })
  if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('Deployment failed.')
  await writeFile(new URL('../../frontend/.env.local', import.meta.url),
    `# Local demo only. No secrets. Restart Vite after redeployment.\nVITE_ESCROW_ADDRESS=${receipt.contractAddress}\nVITE_ESCROW_DEPLOY_BLOCK=${receipt.blockNumber}\nVITE_LOCAL_RPC_URL=${rpc}\n`)
  console.log(`Local Escrow: ${receipt.contractAddress}, block ${receipt.blockNumber}. Wrote frontend/.env.local.`)
  return receipt.contractAddress
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await deployLocal()
