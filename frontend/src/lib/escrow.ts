import { BaseError, formatEther, getAddress, maxUint256, zeroAddress, type Address } from 'viem'
import { chain, configError, escrowAddress, escrowDeployBlock } from '../config'
import { escrowAbi } from '../contracts/escrowAbi'
import { publicClient } from './client'

const statuses = ['Funded', 'Delivered', 'Disputed', 'Completed', 'Refunded'] as const
export type DealStatus = typeof statuses[number]

export interface Deal {
  id: bigint
  buyer: Address
  seller: Address
  amount: string
  deliveryDeadline: Date
  confirmDeadline: Date
  status: DealStatus
  description: string
}

async function configuredAddress(): Promise<Address> {
  if (configError) throw new Error(configError)
  if (!escrowAddress) throw new Error('The Escrow contract address has to be configured.')
  // A custom RPC must actually serve Sepolia, even though the client is typed for it.
  if (await publicClient.getChainId() !== chain.id) {
    throw new Error('The configured RPC is not connected to Sepolia.')
  }
  return escrowAddress
}

function asDate(seconds: bigint): Date {
  const milliseconds = seconds * 1000n
  // Solidity allows timestamps beyond the range supported by JavaScript Date.
  if (milliseconds > 8_640_000_000_000_000n) {
    throw new Error('This deal has a deadline outside the range supported by this browser.')
  }
  return new Date(Number(milliseconds))
}

async function readDeal(address: Address, id: bigint): Promise<Deal> {
  if (id < 1n || id > maxUint256) throw new Error('Enter a valid positive deal ID.')
  const [buyer, seller, amount, deliveryDeadline, confirmDeadline, status, description] =
    await publicClient.readContract({ address, abi: escrowAbi, functionName: 'deals', args: [id] })

  // A missing public mapping entry contains zeroes and would otherwise look Funded.
  if (buyer === zeroAddress) throw new Error(`Deal ${id} does not exist.`)
  if (status >= statuses.length) throw new Error('This contract returned an unknown deal status.')
  return {
    id, buyer, seller, amount: formatEther(amount),
    deliveryDeadline: asDate(deliveryDeadline), confirmDeadline: asDate(confirmDeadline),
    status: statuses[status], description,
  }
}

/** Read the total number of deals created, including settled deals. */
export async function getDealCount(): Promise<bigint> {
  const address = await configuredAddress()
  return publicClient.readContract({ address, abi: escrowAbi, functionName: 'dealCount' })
}

/** Read one deal, with ETH, date, and status values ready for display. */
export async function getDeal(id: bigint): Promise<Deal> {
  return readDeal(await configuredAddress(), id)
}

function isRangeLimit(error: unknown): boolean {
  const message = error instanceof BaseError ? error.message : String(error)
  // Retry smaller ranges only for log-size/range limits, not auth or network errors.
  return /block range|range.{0,40}(limit|wide|large)|too many (results|logs)|query returned more|response size|maximum.{0,30}blocks|limited to.{0,20}blocks/i.test(message)
}

/** Find buyer/seller deals from creation logs, then read their current details. */
export async function getDealsForAddress(address: Address): Promise<Deal[]> {
  const participant = getAddress(address)
  const contract = await configuredAddress()
  if (escrowDeployBlock === undefined) throw new Error('Configure the Escrow deployment block.')
  const latestBlock = await publicClient.getBlockNumber({ cacheTime: 0 })
  const ids = new Set<bigint>()
  let fromBlock = escrowDeployBlock
  let chunkSize = 2000n

  while (fromBlock <= latestBlock) {
    const toBlock = fromBlock + chunkSize - 1n < latestBlock
      ? fromBlock + chunkSize - 1n : latestBlock
    try {
      // Two indexed filters implement buyer OR seller; one filter with both means AND.
      const [buyerLogs, sellerLogs] = await Promise.all([
        publicClient.getContractEvents({
          address: contract, abi: escrowAbi, eventName: 'DealCreated', strict: true,
          args: { buyer: participant }, fromBlock, toBlock,
        }),
        publicClient.getContractEvents({
          address: contract, abi: escrowAbi, eventName: 'DealCreated', strict: true,
          args: { seller: participant }, fromBlock, toBlock,
        }),
      ])
      for (const log of [...buyerLogs, ...sellerLogs]) ids.add(log.args.dealId)
      fromBlock = toBlock + 1n
    } catch (error) {
      const requestedSize = toBlock - fromBlock + 1n
      if (!isRangeLimit(error) || requestedSize === 1n) throw error
      chunkSize = requestedSize / 2n
    }
  }

  const deals: Deal[] = []
  // Sequential reads keep this small foundation gentle on public RPC rate limits.
  for (const id of [...ids].sort((a, b) => a < b ? -1 : a > b ? 1 : 0)) {
    deals.push(await readDeal(contract, id))
  }
  return deals
}
