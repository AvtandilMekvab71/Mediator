# Mediator project rules

- **Product:** Mediator is an escrow "safe" for small online deals, such as Facebook shop sales arranged via Messenger. The buyer locks funds, the seller delivers, the buyer confirms, and funds are released to the seller.
- **Network:** MVP uses a local Hardhat chain (31337) only. Sepolia is planned later.
- **Stack:** Solidity 0.8.x contracts, developed and deployed with Remix; Vite + React + TypeScript + viem frontend.
- **Style:** Use the simplest working solution, avoid unnecessary libraries, keep commits small, and explain non-obvious code with short comments.

## Security rules

- Never create or request real private keys or seed phrases. Only Hardhat's public local test keys are allowed, commented as worthless. Prefer unlocked local accounts without handling keys.
- No mainnet or real funds. Local servers bind to 127.0.0.1 only.
- No new dependency without telling the user first; prefer none.
- No dangerouslySetInnerHTML or eval; no files outside this repository; no sudo.
- Demo signing and time travel must refuse any chain ID other than 31337 and any RPC outside 127.0.0.1.
