# Mediator

Mediator is an escrow safe for small online deals: the buyer locks funds, the seller delivers, and the buyer confirms to release payment.

## Current status

**Working local demo mode only.** Hardhat chain ID **31337**, RPC **http://127.0.0.1:8545**, built-in demo accounts, no wallet connection, no stored private keys, and no real funds. Sepolia is planned later.

The React interface supports creating/funding deals, marking delivery, confirming receipt, missed-delivery refunds, public deadline release, disputes, and both arbiter outcomes. Role buttons show refreshed ETH balances after every action. All deadlines use the latest chain block timestamp. Time-skip controls advance the local chain and mine a block.

The Solidity contract and its existing tests are unchanged. The old read-only Sepolia modules remain as an unused foundation with their existing tests; the demo UI uses `frontend/src/lib/demo.ts` exclusively.

## Run the demo

Use Node.js 24 LTS and npm. From the repository root, open three PowerShell terminals. On a fresh checkout install the existing dependencies first: `npm.cmd ci` inside `contracts`, then `npm.cmd ci` inside `frontend`. No new dependencies were added.

**Terminal 1 - local chain** (leave running):

```powershell
cd contracts
npm.cmd run chain
```

**Terminal 2 - deploy** (wait until Terminal 1 reports its RPC is listening):

```powershell
cd contracts
npm.cmd run deploy:local
```

Deployment compiles the existing contract, uses local account #0 as arbiter, and writes the address, deployment block, and local RPC URL to git-ignored `frontend/.env.local`. This command never deploys to a remote chain.

**Terminal 3 - frontend**:

```powershell
cd frontend
npm.cmd run dev
```

Open **http://127.0.0.1:5173** (or the loopback URL Vite prints if the port is occupied). Start Vite after deploying. After restarting Hardhat, deploy again and restart Vite: restarting the chain clears all deals.

On other shells, use `npm` instead of `npm.cmd`.

## Two-minute demo

1. Choose **Buyer #1**. Leave 1 ETH, delivery in 1 hour and confirmation in 2 days. Click **Create and lock ETH**. Watch the buyer balance drop and the Funded badge appear.
2. Choose **Seller #2**, click **Mark delivered**. Choose **Buyer**, click **Confirm receipt - pay seller**. The badge becomes Completed and the seller balance rises.
3. As **Buyer**, create another deal with the defaults. As **Seller**, mark it delivered. Click **Skip time +3 days**. Choose **Stranger #3**, click **Release to seller**: a silent buyer cannot block payment forever.
4. Create another deal as **Buyer**, mark delivered as **Seller**, then **Open dispute** as Buyer. Choose **Arbiter #0** and click **Pay seller** or **Refund buyer**.
5. Optional refund: create a deal, leave it Funded, skip one hour, then **Claim refund** as Buyer.

Both form deadlines are offsets from the chain time at creation; confirmation must be later than delivery. Deadlines do not reset when delivery is marked. A clock reaching a deadline does not send money: an action must trigger payout. Countdown values are snapshots refreshed after actions or with the Refresh button, using chain time rather than the computer clock.

## Verify the demo

With Terminal 1 stopped (port 8545 must be free), run from the repository root:

```powershell
cd contracts
npm.cmd run compile
npm.cmd test
npm.cmd run typecheck
cd ../frontend
npm.cmd run demo:verify
npm.cmd run build
npm.cmd run lint
npm.cmd test
```

`demo:verify` starts its own loopback Hardhat node, deploys, and exercises the **same helpers as the UI**. It checks normal confirmation, silent-buyer release after time travel, arbitration in both directions, missed-delivery refund, balances, an empty final escrow balance, friendly errors, repeat-payment rejection, and wrong-chain guards. It stops its node and restores any previous `.env.local`; run the three demo terminals afterward for an interactive session. It refuses to use or reset an already running node.

The existing suites contain 108 contract tests and 22 read-helper tests. Contract tests use in-process simulated chains. The demo verification is a separate integration script.

## Project structure

- `contracts/Escrow.sol`: Solidity 0.8.24 escrow; unchanged for the local demo.
- `contracts/test/`: existing lifecycle, permission, deadline, accounting and transfer-safety tests.
- `contracts/scripts/deploy-local.mjs`: guarded local deployment and frontend configuration.
- `frontend/src/lib/demo.ts`: local accounts, snapshots, guarded transaction helpers, friendly errors and time travel.
- `frontend/src/App.tsx`: role selector, deal form, state-aware deal actions and arbiter controls.
- `frontend/scripts/verify-demo.mjs`: local integration proof through shared helpers.
- `docs/SPEC.md`: contract lifecycle and exact deadline rules (its Sepolia notes describe future deployment).

The stack is Solidity, Hardhat, Vite, React, TypeScript and viem. To regenerate the frontend ABI after future contract interface changes, run `npm.cmd run export-abi` inside `contracts`.

## Security and limitations

- Local simulation only. Hardhat public test accounts and their keys are worthless; the app uses unlocked node accounts and stores no keys. Never use real funds, real keys or seed phrases.
- Signing and time travel refuse chain IDs other than 31337; demo RPC must be HTTP on 127.0.0.1. Chain, development server and preview server bind to 127.0.0.1.
- `frontend/.env.local` is ignored by Git. All VITE_ values are public browser configuration and must never contain secrets.
- One immutable arbiter settles every dispute. If the arbiter does nothing, disputed funds remain locked.
- Physical delivery cannot be verified by the contract. This prototype has not received an independent security audit.

Later milestones: Sepolia with wallet connection, a production interface, stablecoins, notifications, and a dispute timeout or jury.
