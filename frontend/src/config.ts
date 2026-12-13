import { getAddress, isAddress, zeroAddress } from 'viem'
import { sepolia } from 'viem/chains'

// VITE_ variables are public in the browser bundle, including any RPC URL.
// Never store private keys or secret credentials in them.
export const chain = sepolia

const rawAddress = import.meta.env.VITE_ESCROW_ADDRESS?.trim() ?? ''
const rawBlock = import.meta.env.VITE_ESCROW_DEPLOY_BLOCK?.trim() ?? ''
const rawRpcUrl = import.meta.env.VITE_SEPOLIA_RPC_URL?.trim() ?? ''

export const escrowAddress = isAddress(rawAddress) && rawAddress !== zeroAddress
  ? getAddress(rawAddress) : undefined
export const escrowDeployBlock = /^\d+$/.test(rawBlock) ? BigInt(rawBlock) : undefined

function validRpcUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
}

// Undefined makes viem select the chain's built-in public endpoint.
export const sepoliaRpcUrl = rawRpcUrl && validRpcUrl(rawRpcUrl) ? rawRpcUrl : undefined

export const configError = !rawAddress
  ? 'The Escrow contract address has to be configured before you can look up deals. Set VITE_ESCROW_ADDRESS in frontend/.env after deployment on Sepolia.'
  : !escrowAddress
    ? 'VITE_ESCROW_ADDRESS must be a valid, nonzero Ethereum address on Sepolia.'
    : escrowDeployBlock === undefined
      ? 'Set VITE_ESCROW_DEPLOY_BLOCK to the Sepolia block number where Escrow was deployed (a whole number, including 0).'
      : rawRpcUrl && !sepoliaRpcUrl
        ? 'VITE_SEPOLIA_RPC_URL must be a public HTTP(S) URL without username or password credentials.'
        : undefined
