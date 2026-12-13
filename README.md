# Mediator

Mediator is an escrow safe for small online deals, such as a Facebook shop sale arranged through Messenger. The buyer creates a deal and locks the payment in one transaction. The seller delivers, and the buyer confirms receipt to release the money. Deadlines provide refund and payment paths, and one fixed arbiter resolves disputes. This prototype uses **Sepolia test ETH only**.

## How a deal works

1. The buyer creates and funds a deal with a seller, a description of at most 280 UTF-8 bytes, and delivery and confirmation deadlines. The contract has one immutable arbiter; that address cannot be the buyer or seller.
2. The seller checks the terms, delivers, and marks delivery **before** the delivery deadline.
3. The buyer confirms receipt **before** the confirmation deadline, paying the seller.
4. If delivery was never marked, the buyer can request a refund **at or after** the delivery deadline.
5. If delivery was marked and the buyer stays silent, **anyone must trigger** release at or after the confirmation deadline. Passing time alone does not send money.
6. Before the confirmation deadline, the buyer can dispute a delivered deal. Only the arbiter can then settle it, paying the entire amount to the seller or refunding the buyer.

```mermaid
stateDiagram-v2
    [*] --> Funded: Buyer creates and pays
    Funded --> Delivered: Seller marks delivery before deadline
    Funded --> Refunded: Buyer claims missed-delivery refund
    Delivered --> Completed: Buyer confirms or anyone releases after deadline
    Delivered --> Disputed: Buyer disputes before confirmation deadline
    Disputed --> Completed: Arbiter pays seller
    Disputed --> Refunded: Arbiter refunds buyer
    Completed --> [*]
    Refunded --> [*]
```

Completed and Refunded are final: a deal can pay out only once. Both deadlines are fixed absolute timestamps; marking delivery does not reset them. See [the full specification](docs/SPEC.md) for exact roles and time rules.

## Project structure

- **contracts/** — Solidity 0.8.24 escrow, standalone Hardhat/TypeScript/viem tests, and the ABI export helper.
- **frontend/** — Vite + React + TypeScript app using viem for read-only Sepolia access.
- **docs/** — Lifecycle specification, known limitations, automated testing notes, and optional Remix checks.

## Prerequisites and quick start

Use **Node.js 24 LTS** (validated with 24.21.0) and npm. Git is needed to clone and commit the project. No wallet or private key is needed to run the tests or read-only app.

From the repository root, run the contract tests:

```sh
cd contracts && npm ci && npm test
```

The tests use disposable in-process simulated chains. They do not connect to an external network. They cover lifecycle paths, deadline boundaries, validation, permissions, events, accounting, double-payout prevention, rejecting recipients, and a payout callback. See [the testing guide](docs/TESTING.md).

From the repository root in another terminal, start the frontend:

```sh
cd frontend && npm install && npm run dev
```

Open the local URL printed by Vite. The app opens without configuration and explains that a contract address needs to be configured. Lookups become available after setting the deployment values below. In Windows PowerShell with script execution disabled, use `npm.cmd` instead of `npm`.

Frontend production and lint checks, inside `frontend/`:

```sh
npm run build
npm run lint
npm test
```

## Configuration

Copy `frontend/.env.example` to `frontend/.env`, then fill in the deployment values. For example, from `frontend/` in PowerShell:

```powershell
Copy-Item .env.example .env
```

| Variable | Purpose |
| --- | --- |
| `VITE_ESCROW_ADDRESS` | The deployed Escrow contract's nonzero Sepolia address, beginning with `0x`. Leave empty until deployment. |
| `VITE_ESCROW_DEPLOY_BLOCK` | The whole-number Sepolia block where Escrow was deployed. Required when configuring the address; log searches include this block. `0` is accepted but scanning from genesis can be very slow. |
| `VITE_SEPOLIA_RPC_URL` | Optional public HTTP(S) Sepolia endpoint. Leave empty to use viem's built-in Sepolia endpoint. Public providers can impose rate and log-history limits. |

**`frontend/.env` is never committed.** The frontend ignore rules also exclude `.env.*`, except the safe `.env.example`. **All `VITE_` variables are public in the browser bundle.** Never put a private key or secret RPC credential in them. The application fixes its chain to Sepolia and checks the RPC's reported chain ID before reading contracts. Restart Vite after editing the environment; rebuild production bundles when configuration changes.

The ABI is generated from the compiled contract. Inside `contracts/`, run:

```sh
npm run export-abi
```

This compiles using the pinned solc 0.8.24 package and writes `frontend/src/contracts/escrowAbi.ts`. The generated file belongs in Git so running the frontend does not require the contract toolchain. Regenerate and commit it after interface changes.

## Current status

- Escrow supports creation with funding, reported delivery, confirmation, missed-delivery refunds, deadline release, and both arbitration outcomes. The contract suite contains 108 passing tests from Task 3.
- Frontend foundation provides a Sepolia public client, typed deal count and detail readers, and buyer/seller discovery from `DealCreated` logs.
- The temporary UI displays a deal by ID, with validation, loading, error, and missing-configuration messages. It shows amounts in ETH and deadlines in the device's local time zone.
- The frontend's 22 tests use mocked client responses to check configuration, deal formatting, indexed buyer/seller searches, chunk boundaries, deduplication, and RPC error handling. They make no network requests and deploy nothing.
- Address-based discovery is available as a helper for future screens. It searches both indexed roles, deduplicates IDs, sorts them ascending, and reads current details. It starts with 2,000-block chunks and reduces ranges if a provider reports a block-range or log-size limit. Other RPC failures are surfaced; no partial result is returned.
- Wallet connection, deal creation/funding in the app, all transaction buttons, address-based lists, and the final interface design are still planned.

## Deployment

**Sepolia address: not deployed yet**

No deployment is performed by the setup, ABI export, or frontend commands. After a future Sepolia deployment, record the contract address and deployment block in your local environment. The frontend should use an instance with the exported ABI. Live-contract lookups cannot be verified until an instance is deployed and configured.

## Security and limitations

- **Sepolia test ETH only. Never use real money or private keys.** No private key is needed or included in this project.
- If the arbiter never resolves a dispute, the funds stay locked. An arbiter timeout or jury is planned.
- The contract cannot verify physical delivery.
- The seller must check the deal terms in the app before delivering.
- Frontend reads are snapshots, not real-time monitoring. Look up a deal again to refresh; blockchain reorganizations or provider limitations can affect recent log results.

Read [docs/SPEC.md](docs/SPEC.md) before working with deals. This prototype has automated tests but has not had an independent security audit.

## Roadmap

- Add wallet connection and transaction flows, then the full interface.
- Replace the single arbiter with a decentralized jury, including a plan for unresolved disputes.
- Support stablecoin payments.
- Add notifications for delivery, confirmation deadlines, and disputes.
