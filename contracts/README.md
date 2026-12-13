# Contracts

`Escrow.sol` implements Mediator's escrow using Solidity 0.8.24. External network use is Sepolia testnet only, with test ETH. No deployment scripts, RPC URLs, or private keys are included.

Use Node.js 24 LTS. Run `npm ci`, then `npm test` from this directory. Run `npm run typecheck` to check TypeScript. On Windows PowerShell with script execution disabled, use `npm.cmd`.

Tests use TypeScript, viem, and Hardhat's in-process simulator. `npm run compile` compiles explicit source files using the pinned local solc 0.8.24 package; this avoids scanning dependencies in this directory. Test fixtures are disposable and local.

See [the specification](../docs/SPEC.md) and [testing guide](../docs/TESTING.md) for lifecycle rules, test groups, results, assumptions, and an optional Remix checklist.

Run `npm run export-abi` here to compile and regenerate `frontend/src/contracts/escrowAbi.ts`. Commit the generated ABI whenever the contract interface changes; do not edit the ABI file by hand.
