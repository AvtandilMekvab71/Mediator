# Mediator frontend

The active UI is a local Hardhat demo on chain 31337. Follow the three-terminal setup and two-minute walkthrough in [the root README](../README.md).

From this directory: `npm.cmd run dev`, `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd test`.

Run `npm.cmd run demo:verify` with port 8545 free to verify all payout routes through the UI helpers. Compile once in `contracts/` first. Deployment writes the git-ignored `.env.local`; restart Vite after redeployment.

No wallet extension, real keys, remote network or new dependency is needed.
