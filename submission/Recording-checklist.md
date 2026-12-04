# Assignment 3 recording checklist

Use a fresh Sepolia deployment. Start a continuous screen recording before initializing liquidity or entering the request amount. Keep the app and wallet confirmations readable. Do not show .env, private keys, recovery phrases, or Alchemy credentials.

1. Show the deployment wallet address and Sepolia network.
2. Select Add USDC + LAND to pool; wait for confirmation. Wallet: 0 USDC / 0 LAND. Pool: 1,000 USDC / 100 LAND.
3. Enter 100 in Request mock USDC and request it. Confirm and wait. Wallet: 100 / 0. Pool: 900 / 100.
4. Enter 20 LAND. Show the 20-USDC quote. Approve USDC, wait, confirm buy, wait. Wallet: 80 / 20. Pool: 920 / 80.
5. Advance 5 Years. Confirm and wait. Show Year 5 and price 5; balances remain 80 / 20 and 920 / 80.
6. Sell 20 LAND. Show the 100-USDC quote. Approve LAND, wait, confirm sell, wait. Wallet: 180 / 0. Pool: 820 / 100.
7. Show Return to Year 0, then View current year. On-chain year remains 5; balances remain unchanged.
8. Show the Activity links for both approvals, buy, advance, and sell. Stop recording only after the final balances are visible.

Save the MP4. Copy actual public contract addresses, deployment transaction hashes, transaction links and observed balances into README.md. Use observed results, not just the expected values above.

Submit the instructor-facing GitHub pull request URL and MP4 (or an accessible recording link) on Brightspace.
