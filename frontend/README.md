# Mediator frontend

See the [root README](../README.md) for the project overview, Node.js prerequisites, setup, Sepolia configuration, ABI generation, status, and security limitations.

From this folder, run `npm install`, then `npm run dev`. Verify changes with `npm run build`, `npm run lint`, and `npm test` (22 mocked read-helper tests; no network needed). In PowerShell with script execution disabled, use `npm.cmd`.

This is a read-only Vite + React + TypeScript app using viem. No wallet connection, signing key, or transactions are needed. Copy `.env.example` to `.env` after a Sepolia deployment, fill in the public configuration, and restart Vite. Without an address, the app displays setup guidance.
