# Finish setup before you record

Everything except **Alchemy login** and **Sepolia gas** is automated.

## Your deployment wallet

Import this account into MetaMask (same wallet as `.env` — never commit or show the private key on video):

- Address: `0x5e65B4108B7C17BAD93b823fe7d9AA0D2aC4B89d`
- Network: **Ethereum Sepolia**

## One-time setup (you)

1. **Alchemy** — Done. Your new **Dev Tool** app’s Sepolia HTTPS URL is already in `.env` as `SEPOLIA_RPC_URL`.

2. **Gas** — Done (Google Cloud [Sepolia faucet](https://cloud.google.com/application/web3/faucet/ethereum/sepolia) → deploy wallet). If you redeploy, fund again first.

## Run automation

```bash
node scripts/finish-pre-recording.mjs
```

This deploys to Sepolia, sets `VITE_POOL_ADDRESS` in `.env`, and fills contract addresses in `README.md`.

## Record the demo

```bash
npm run dev
```

Open the URL, connect the deployment wallet, and follow the assignment PDF flow. Add demo tx hashes and your video link to `README.md`, then push and open the PR.