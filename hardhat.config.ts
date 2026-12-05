import { defineConfig, configVariable } from "hardhat/config";
import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import nodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  plugins: [hardhatEthers, nodeTestRunner],
  solidity: "0.8.28",
  networks: {
    hardhat: { type: "edr-simulated", chainType: "l1" },
    sepolia: {
      type: "http",
      chainType: "l1",
      chainId: 11155111,
      // Sepolia's suggested tip can be ~2 wei, which leaves transactions stuck
      // in the mempool. A fixed 0.2 gwei price is far above the base fee and confirms reliably.
      gasPrice: 200_000_000,
      // Lazy variables: local commands never need credentials.
      url: configVariable("SEPOLIA_RPC_URL"),
      accounts: [configVariable("SEPOLIA_PRIVATE_KEY")],
    },
  },
});
