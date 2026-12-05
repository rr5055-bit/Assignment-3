#!/usr/bin/env node
import { existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { JsonRpcProvider, Wallet, formatEther, parseEther } from "ethers";

if (existsSync(".env")) process.loadEnvFile(".env");

const wallet = new Wallet(process.env.SEPOLIA_PRIVATE_KEY);
const provider = new JsonRpcProvider(process.env.SEPOLIA_RPC_URL);
const target = parseEther("0.001");
const maxWaitMs = Number(process.env.WAIT_FUND_MS ?? 10 * 60 * 1000);
const intervalMs = 15_000;

console.log(`Watching ${wallet.address} for >= ${formatEther(target)} Sepolia ETH...`);
const start = Date.now();
try {
  while (Date.now() - start < maxWaitMs) {
    const balance = await provider.getBalance(wallet.address);
    console.log(`${new Date().toISOString()} balance ${formatEther(balance)} ETH`);
    if (balance >= target) {
      console.log("Funded. Running finish-pre-recording...");
      execSync("node scripts/finish-pre-recording.mjs", { stdio: "inherit" });
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  console.error("Timed out waiting for funds. Send Sepolia ETH to the address above, then rerun.");
  process.exit(1);
} finally {
  provider.destroy();
}