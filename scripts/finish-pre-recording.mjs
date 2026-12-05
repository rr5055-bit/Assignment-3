#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { JsonRpcProvider, Wallet, formatEther, parseEther } from "ethers";

if (existsSync(".env")) process.loadEnvFile(".env");

const required = ["SEPOLIA_RPC_URL", "SEPOLIA_PRIVATE_KEY"];
for (const name of required) {
  if (!process.env[name] || process.env[name].includes("YOUR_")) {
    throw new Error(`Missing ${name} in .env`);
  }
}

const wallet = new Wallet(process.env.SEPOLIA_PRIVATE_KEY);
const provider = new JsonRpcProvider(process.env.SEPOLIA_RPC_URL);
const balance = await provider.getBalance(wallet.address);
console.log(`Deployer ${wallet.address}`);
console.log(`Sepolia balance: ${formatEther(balance)} ETH`);
if (balance < parseEther("0.001")) {
  throw new Error(
    `Need Sepolia ETH on ${wallet.address}. Send ~0.01 ETH from MetaMask, or use https://www.alchemy.com/faucets/ethereum-sepolia`,
  );
}
provider.destroy();

execSync("node scripts/check-sepolia.mjs", { stdio: "inherit" });
execSync("npx hardhat run scripts/deploy.ts --network sepolia", { stdio: "inherit" });

const deployment = JSON.parse(readFileSync("frontend/public/deployment.json", "utf8"));
const pool = deployment.pool;
if (!pool) throw new Error("deployment.json missing pool");

let env = readFileSync(".env", "utf8");
if (/^VITE_POOL_ADDRESS=.*/m.test(env)) {
  env = env.replace(/^VITE_POOL_ADDRESS=.*/m, `VITE_POOL_ADDRESS=${pool}`);
} else {
  env += `\nVITE_POOL_ADDRESS=${pool}\n`;
}
writeFileSync(".env", env);
console.log(`Updated .env VITE_POOL_ADDRESS=${pool}`);

let readme = readFileSync("README.md", "utf8");
const usdc = deployment.usdc;
const land = deployment.land;
readme = readme.replace(
  "| Mock USDC | | https://sepolia.etherscan.io/address/ |",
  `| Mock USDC | \`${usdc}\` | https://sepolia.etherscan.io/address/${usdc} |`,
);
readme = readme.replace(
  "| LAND | | https://sepolia.etherscan.io/address/ |",
  `| LAND | \`${land}\` | https://sepolia.etherscan.io/address/${land} |`,
);
readme = readme.replace(
  "| LandPool | | https://sepolia.etherscan.io/address/ |",
  `| LandPool | \`${pool}\` | https://sepolia.etherscan.io/address/${pool} |`,
);
readme = readme.replace(
  /Demo video: not recorded yet\.[^\n]*/,
  "Demo video: pending — record after running `npm run dev` and connecting MetaMask on Sepolia.",
);
writeFileSync("README.md", readme);
console.log("Updated README with deployed contract addresses.");
console.log("Next: npm run dev — import the .env wallet in MetaMask and record the demo flow.");