
import { ethers } from "ethers";
import { readFileSync } from "node:fs";

const env = readFileSync(".env", "utf8");
const rpc = env.match(/^SEPOLIA_RPC_URL=(.+)$/m)?.[1]?.trim();
const poolAddress = env.match(/^VITE_POOL_ADDRESS=(.+)$/m)?.[1]?.trim();

if (!rpc || !poolAddress) {
  throw new Error("Missing environment variables");
}

const provider = new ethers.JsonRpcProvider(rpc);
const pool = new ethers.Contract(
  poolAddress,
  [
    "function usdc() view returns (address)",
    "function land() view returns (address)",
    "function currentYear() view returns (uint256)",
    "function liquidityInitialized() view returns (bool)"
  ],
  provider
);

const usdc = new ethers.Contract(
  await pool.usdc(),
  ["function balanceOf(address) view returns (uint256)"],
  provider
);

const land = new ethers.Contract(
  await pool.land(),
  ["function balanceOf(address) view returns (uint256)"],
  provider
);

const walletAddress = "0xCe0040b4D055ef9ec38331f15eC0a4a0a023f0fd";

console.log("Year:", (await pool.currentYear()).toString());
console.log("Initialized:", await pool.liquidityInitialized());
console.log("Wallet USDC:", ethers.formatUnits(await usdc.balanceOf(walletAddress), 6));
console.log("Wallet LAND:", (await land.balanceOf(walletAddress)).toString());
console.log("Pool USDC:", ethers.formatUnits(await usdc.balanceOf(poolAddress), 6));
console.log("Pool LAND:", (await land.balanceOf(poolAddress)).toString());
