import { existsSync } from "node:fs";

export async function checkSepolia() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.SEPOLIA_RPC_URL;
  const key = process.env.SEPOLIA_PRIVATE_KEY;
  if (!url || !key || url.includes("YOUR_") || key.includes("YOUR_")) {
    throw new Error("Copy .env.example to .env and fill in SEPOLIA_RPC_URL and SEPOLIA_PRIVATE_KEY before deploying.");
  }
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.hostname !== "eth-sepolia.g.alchemy.com") {
    throw new Error("SEPOLIA_RPC_URL must be an Alchemy Ethereum Sepolia HTTPS URL.");
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("SEPOLIA_PRIVATE_KEY must be 0x followed by 64 hex digits.");
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("RPC request failed");
    const result = await response.json();
    const chainId = BigInt(result.result);
    if (chainId !== 11155111n) throw new Error("RPC chain ID is not Sepolia (11155111). No transactions sent.");
  } catch (error) {
    // Do not print RPC errors containing the private Alchemy URL.
    if (error.message.startsWith("RPC chain ID")) throw error;
    throw new Error("Could not verify Sepolia RPC. Check your Alchemy URL and connection. No transactions sent.");
  }
}

if (process.argv[1]?.endsWith("check-sepolia.mjs")) {
  try { await checkSepolia(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
