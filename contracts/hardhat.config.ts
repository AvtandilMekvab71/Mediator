import { createRequire } from "node:module";
import { defineConfig } from "hardhat/config";
import hardhatViem from "@nomicfoundation/hardhat-viem";
import hardhatNodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";

const require = createRequire(import.meta.url);

export default defineConfig({
  plugins: [hardhatViem, hardhatNodeTestRunner],
  // npm run compile names Escrow.sol explicitly to avoid scanning node_modules.
  paths: { sources: ".", tests: { nodejs: "./test" } },
  solidity: {
    version: "0.8.24",
    // Use the pinned npm compiler so compilation needs no compiler download.
    path: require.resolve("solc/soljson.js"),
    settings: { evmVersion: "shanghai", optimizer: { enabled: false } },
  },
});
