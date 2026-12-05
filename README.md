# Assignment 3 - LAND Token Exchange

**Name:** Zimeng Li

**NetID:** zl6655

**Course:** Introduction to Blockchain and Distributed Ledger Technology

**Network:** Ethereum Sepolia (Chain ID: 11155111)

## Project Overview

This project implements a two-token trading simulation using Solidity, Hardhat, and MetaMask on Ethereum Sepolia.

The liquidity pool starts with 1,000 mock USDC and 100 LAND. At Year 0, each LAND costs 1 mock USDC. After advancing the simulation to Year 5, the price increases to 5 mock USDC per LAND.

The simulation includes liquidity initialization, requesting mock USDC, buying and selling LAND, and viewing historical prices.

## Setup and Testing

The project uses the provided frontend and Hardhat setup.

1. Install dependencies with `npm install`.
2. Configure the Sepolia RPC URL and test wallet in `.env`.
3. Compile the contracts with `npm run compile`.
4. Run the tests with `npm test`.
5. Deploy with `npm run deploy:sepolia`.
6. Set `VITE_POOL_ADDRESS` in `.env` and start the frontend with `npm run dev`.

The `.env` file and private keys should not be committed to Git.

### Test Results

Command: `npm test`

Result: **15 passing, 0 failing**

All 15 test scenarios passed, covering initialization, permissions, token supplies, balance checks, trading, year advancement, and failed transaction handling.

## Deployed Contracts

Network: Ethereum Sepolia

| Contract | Address |
|---|---|
| MockUSDC | `0xaD6753E6388f1ED5292E630892062244f2BE418d` |
| LandToken | `0x73D07B85F4a06b5c61b7C593D1eAEAC4b180E838` |
| LandPool | `0xd44cF5b5D3a376ad3Be9Ab8Cb7865b3b3DFa8616` |


### Deployment Transactions

- MockUSDC Deployment: [Etherscan](https://sepolia.etherscan.io/tx/0x89576c606f2b6d71f5bff5413c243b13775d7de7ad6b9901825019a450cd482e)
- LandToken Deployment: [Etherscan](https://sepolia.etherscan.io/tx/0xf5d285a6b0f647d3393cdb3d4efef769803b3d8994771de461fba20b4fb6d520)
- LandPool Deployment: [Etherscan](https://sepolia.etherscan.io/tx/0xf0833c2f395d5546ff5f32ffefd9376d79fc08ff2a088052f62ae8964ed6867e)


### Contract Links

- [MockUSDC on Etherscan](https://sepolia.etherscan.io/address/0xaD6753E6388f1ED5292E630892062244f2BE418d)
- [LandToken on Etherscan](https://sepolia.etherscan.io/address/0x73D07B85F4a06b5c61b7C593D1eAEAC4b180E838)
- [LandPool on Etherscan](https://sepolia.etherscan.io/address/0xd44cF5b5D3a376ad3Be9Ab8Cb7865b3b3DFa8616)

## Sepolia Transaction Links

The following transactions were completed during the trading simulation.

| Operation | Transaction |
|---|---|
| Approve mock USDC | [View on Etherscan](https://sepolia.etherscan.io/tx/0xefae35e3871c0e1c00e09d37dd12784bd39ccc96596bbb3bee19849b63d133cd) |
| Buy 20 LAND | [View on Etherscan](https://sepolia.etherscan.io/tx/0x9b01aed88bec300978757f42059020aceea79f7c4bf3688ad5cac37e0be8e49f) |
| Advance 5 Years | [View on Etherscan](https://sepolia.etherscan.io/tx/0x4750cf1eb341d7e6b1cbec25cd46a6a348f04c86f419e4ac034b675a9172983f) |
| Approve LAND | [View on Etherscan](https://sepolia.etherscan.io/tx/0x47233bc10df203faf7a18fd28135054ae9b9b948fb469459fb8be4bc6065b476) |
| Sell 20 LAND | [View on Etherscan](https://sepolia.etherscan.io/tx/0xbf1c6f8dd002af8dcfb057967298c9817c0e453a71c86d3a27421f93c2e5a489) |

## Trading Simulation Results

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---:|---:|---:|---:|
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance 5 Years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

At Year 0, I bought 20 LAND for 20 mock USDC. At Year 5, I sold the same 20 LAND for 100 mock USDC.

The final wallet balance was 180 mock USDC and 0 LAND. Returning to the Year 0 historical view did not change the current on-chain year or token balances.

### Pool Reserve Explanation

The 100 mock USDC paid for the sale came from the pool's existing reserves. The pool's USDC balance decreased from 920 to 820, while its LAND balance increased from 80 to 100. No additional tokens were minted during the sale.

## Demo Video

[Assignment 3 - LAND Token Exchange Demo (YouTube)](https://youtu.be/9JED16Y-YDM)

The recording demonstrates liquidity initialization, requesting mock USDC, buying 20 LAND, advancing to Year 5, selling 20 LAND, and switching between historical and current views.

### Note on the Demo Recording

While showing the transaction records on Etherscan, I accidentally opened a failed transaction from an earlier test. This transaction is unrelated to the completed assignment. Since the video is required to be continuous and unedited, I kept this part in the recording.

Please disregard this earlier transaction when reviewing the demo. All required transactions in the simulation were completed successfully, and the final balances match the expected results. I would appreciate it if this unrelated record could be excluded from the grading. Thank you for your understanding.

[Previous failed transaction](https://sepolia.etherscan.io/tx/0x5c4f9b2b9a7065876332973f5c9f9eb60a92851a5e1bb874e6118c3ed07e55ec)