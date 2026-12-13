interface ImportMetaEnv {
  readonly VITE_ESCROW_ADDRESS?: string
  readonly VITE_ESCROW_DEPLOY_BLOCK?: string
  readonly VITE_SEPOLIA_RPC_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
