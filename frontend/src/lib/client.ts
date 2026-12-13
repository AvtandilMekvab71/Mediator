import { createPublicClient, http } from 'viem'
import { chain, sepoliaRpcUrl } from '../config'

// This client can read Sepolia without a wallet, account, or signing key.
export const publicClient = createPublicClient({
  chain,
  transport: http(sepoliaRpcUrl),
})
