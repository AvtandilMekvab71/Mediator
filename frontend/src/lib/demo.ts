import { BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, formatEther, getAddress, http, isAddress, parseEther, zeroAddress, type Abi, type Address } from 'viem'
import { hardhat } from 'viem/chains'
import { escrowAbi } from '../contracts/escrowAbi'

export const roles = ['Arbiter', 'Buyer', 'Seller', 'Stranger'] as const
export type Role = typeof roles[number]
const statuses = ['Funded', 'Delivered', 'Disputed', 'Completed', 'Refunded'] as const
const rpc = import.meta.env.VITE_LOCAL_RPC_URL || 'http://127.0.0.1:8545'
const rawAddress = import.meta.env.VITE_ESCROW_ADDRESS || ''
const address = isAddress(rawAddress) && rawAddress !== zeroAddress ? getAddress(rawAddress) : undefined

function checkRpc() {
  const url = new URL(rpc)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password) {
    throw new Error('Demo RPC must be HTTP on 127.0.0.1.')
  }
}
// Fail before constructing a transport that could contact a nonlocal server.
checkRpc()
export const demoClient = createPublicClient({ chain: hardhat, transport: http(rpc), cacheTime: 0 })
const wallet = createWalletClient({ chain: hardhat, transport: http(rpc) })

export async function assertLocal() {
  checkRpc()
  if (await demoClient.getChainId() !== 31337) throw new Error('Demo actions require local chain ID 31337.')
}

function contractAddress() {
  if (!address) throw new Error('Run npm run deploy:local in contracts, then restart the frontend.')
  return address
}

export async function demoAccounts() {
  await assertLocal()
  // Hardhat public test accounts are worthless. Signing stays in the local node; no keys are stored.
  const accounts = await wallet.getAddresses()
  const expected = ['0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266', '0x70997970c51812dc3a010c7d01b50e0d17dc79c8', '0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc', '0x90f79bf6eb2c4f870365e785982e1f101e93b906']
  if (expected.some((value, i) => accounts[i]?.toLowerCase() !== value)) {
    throw new Error('Start Hardhat with its built-in demo accounts.')
  }
  return accounts.slice(0, 4)
}

export interface DemoDeal {
  id: bigint; buyer: Address; seller: Address; amount: string
  deliveryDeadline: bigint; confirmDeadline: bigint
  status: typeof statuses[number]; description: string
}

export async function snapshot() {
  const accounts = await demoAccounts()
  const contract = contractAddress()
  const block = await demoClient.getBlock()
  const blockNumber = block.number
  const balances = await Promise.all(accounts.map(account => demoClient.getBalance({ address: account, blockNumber })))
  const count = await demoClient.readContract({ address: contract, abi: escrowAbi, functionName: 'dealCount', blockNumber })
  const deals: DemoDeal[] = []
  for (let id = 1n; id <= count; id++) {
    const [buyer, seller, amount, deliveryDeadline, confirmDeadline, status, description] =
      await demoClient.readContract({ address: contract, abi: escrowAbi, functionName: 'deals', args: [id], blockNumber })
    deals.push({ id, buyer, seller, amount: formatEther(amount), deliveryDeadline, confirmDeadline, status: statuses[status], description })
  }
  return { chainId: 31337, now: block.timestamp, accounts, balances: balances.map(balance => formatEther(balance)), deals }
}

const messages: Record<string, string> = {
  TooEarly: 'This deadline has not arrived. Skip time or wait.',
  TooLate: 'The deadline has passed for this action.',
  Unauthorized: 'This account cannot perform that action.',
  InvalidStatus: 'The deal is no longer in the required state. Refresh it.',
  TransferFailed: 'Payment failed; the deal and funds remain unchanged.',
  ZeroAmount: 'Enter an amount greater than zero.',
  InvalidSeller: 'Choose a seller different from the buyer.',
  ArbiterIsParty: 'The arbiter cannot be the buyer or seller.',
  DescriptionTooLong: 'Keep the description within 280 UTF-8 bytes.',
  InvalidDeadlines: 'Delivery must be in the future; confirmation must be later than delivery.',
  DealNotFound: 'This deal does not exist.', InvalidArbiter: 'The arbiter address is invalid.',
}
export function friendlyError(error: unknown): string {
  if (error instanceof BaseError) {
    const reverted = error.walk(cause => cause instanceof ContractFunctionRevertedError)
    if (reverted instanceof ContractFunctionRevertedError && reverted.data?.errorName) {
      return messages[reverted.data.errorName] || 'The contract rejected this action.'
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  for (const [name, friendly] of Object.entries(messages)) if (new RegExp(`\\b${name}\\b`).test(message)) return friendly
  if (/fetch|HTTP request|ECONNREFUSED/i.test(message)) return 'Cannot reach Hardhat. Start npm run chain in contracts.'
  return error instanceof BaseError ? 'Local transaction failed. Check the chain and account balance, then refresh.' : message
}

type Action = 'markDelivered' | 'claimRefund' | 'confirmReceipt' | 'openDispute' | 'release' | 'resolveDispute' | 'createDeal'
async function send(role: Role, functionName: Action, args: readonly unknown[], value?: bigint) {
  try {
    await assertLocal()
    const accounts = await demoAccounts()
    const account = accounts[roles.indexOf(role)]
    if (!account) throw new Error('Select a built-in demo role.')
    // This dispatcher handles several ABI signatures; exported helpers supply their arguments.
    const request = { address: contractAddress(), abi: escrowAbi as Abi, functionName, args, account, value }
    // Simulate first to decode contract custom errors; check the chain again immediately before signing.
    await demoClient.simulateContract(request)
    await assertLocal()
    const hash = await wallet.writeContract(request)
    const receipt = await demoClient.waitForTransactionReceipt({ hash })
    if (receipt.status !== 'success') throw new Error('Transaction reverted. Refresh and check the deadline.')
    return receipt
  } catch (error) { throw new Error(friendlyError(error)) }
}

export async function createDeal(role: Role, amount: string, description: string, deliverySeconds: number, confirmSeconds: number) {
  try {
    if (new TextEncoder().encode(description).length > 280) throw new Error(messages.DescriptionTooLong)
    if (!Number.isSafeInteger(deliverySeconds) || !Number.isSafeInteger(confirmSeconds) || deliverySeconds <= 0 || confirmSeconds <= deliverySeconds) throw new Error(messages.InvalidDeadlines)
    const accounts = await demoAccounts()
    const now = (await demoClient.getBlock()).timestamp
    return await send(role, 'createDeal', [accounts[2], description, now + BigInt(deliverySeconds), now + BigInt(confirmSeconds)], parseEther(amount))
  } catch (error) { throw new Error(friendlyError(error)) }
}
export const markDelivered = (role: Role, id: bigint) => send(role, 'markDelivered', [id])
export const claimRefund = (role: Role, id: bigint) => send(role, 'claimRefund', [id])
export const confirmReceipt = (role: Role, id: bigint) => send(role, 'confirmReceipt', [id])
export const openDispute = (role: Role, id: bigint) => send(role, 'openDispute', [id])
export const release = (role: Role, id: bigint) => send(role, 'release', [id])
export const resolveDispute = (role: Role, id: bigint, paySeller: boolean) => send(role, 'resolveDispute', [id, paySeller])

export async function skipTime(seconds: number) {
  await assertLocal()
  if (![3600, 86400, 259200].includes(seconds)) throw new Error('Choose a demo time step.')
  await demoClient.request({ method: 'evm_increaseTime' as never, params: [seconds] as never })
  await assertLocal()
  await demoClient.request({ method: 'evm_mine' as never })
}
