# Assignment 3 - LAND Token Exchange

Student: Yang Han (yh4202)

Build a two-token trading simulation on Ethereum Sepolia using Solidity, Hardhat, Alchemy, and MetaMask. The frontend and deployment setup are provided.

Read the **assignment instructions PDF** for the full requirements, setup details, and demonstration steps.

## High-level steps

1. Fork this repository, clone your fork, and create a branch for your submission.
2. Install the dependencies and configure your Alchemy Sepolia endpoint and test-wallet credentials in `.env`.
3. Complete the smart contract TODOs and the pending tests, then compile and run the tests.
4. Deploy the contracts to Sepolia. Add the printed pool address to `.env` as `VITE_POOL_ADDRESS`.
5. Start the provided frontend, connect your deployment wallet, and complete the demonstration described in the assignment PDF.
6. Push your completed work to your fork and open a pull request to the original repository.

Use a dedicated test wallet funded with Sepolia ETH for gas. Keep `.env` and your private keys out of Git and your recording.

## Deliverables

- The **pull request URL** for your completed work.
- An **end-to-end demonstration recording**, submitted as an MP4 file or an accessible video link. Follow the recording requirements in the assignment PDF.

## Local checks

- `npm run compile`: passed
- `npm test`: 15 passing
- `npm run build`: passed

## Sepolia deployment

- Admin wallet: `0xA40Fb52f591841e30547a11aF6927746ee57D9c0`
- Mock USDC: `0x28e20f4a9B70779BD209dB8389af7c5A7556AC69`
- LAND: `0x9446acbf85fca1C4229E4d7b6f727a60Db154A78`
- LandPool: `0xaE72018c37A51f3bF7304D630BeF2e2034Cc9857`

Deployment transactions: [Mock USDC](https://sepolia.etherscan.io/tx/0x7b40acf1d3f8890a2b49a629b9bc773c2501a735e4e32d0ba19ef0d35c00892a), [LAND](https://sepolia.etherscan.io/tx/0xf5256e16f009096fa5ac8c92451d3d2e3a6e6682b44b361feea8ecbfe303901b), [LandPool](https://sepolia.etherscan.io/tx/0x1b1edd35add111c7021ec688fba18609f3a6340a0d6160c3b5a7107f4aef3e40).

Demonstration transactions: [Initialize pool](https://sepolia.etherscan.io/tx/0xd1233b6343e3cc2e8ab447f88e24038f1752340b3e6db20c6440208793a6b7b3), [Request 100 mock USDC](https://sepolia.etherscan.io/tx/0x00ad7a9c42250a51bc710abdc8126b7cd03ee48683834e2b291dec662e8daf22), [Approve mock USDC](https://sepolia.etherscan.io/tx/0x9d17d988c8fae460ed2c55e0fecad3af0df108da92401a57a4c806ad52bfaf75), [Buy 20 LAND](https://sepolia.etherscan.io/tx/0x668483dfa8810f5a5f576b707f3ac3017278848b67030f826d8597d6caf7f280), [Advance five years](https://sepolia.etherscan.io/tx/0x9a753357b2a16b43a714c856272ff1d9cd48d0185ed9f647a5882d4c7be3534b), [Approve LAND](https://sepolia.etherscan.io/tx/0x6919128bf956bfdde5fa0ae99bf57d1ae567e58e53cccd37432c7aaf22654aad), [Sell 20 LAND](https://sepolia.etherscan.io/tx/0xa3409d624ccc87f65f414c3259ed7e4c328b24e56d3f6c89619c17f281f41c7b).

## Observed balances

| Stage | Wallet mUSDC | Wallet LAND | Pool mUSDC | Pool LAND |
| --- | ---: | ---: | ---: | ---: |
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 mUSDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

The 100 mock USDC paid on the sale comes from the pool's existing reserves. Selling returns 20 LAND to the pool and reduces its mock USDC reserve from 920 to 820.
