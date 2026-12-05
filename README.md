# Assignment 3 - LAND Token Exchange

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




# Assignment 3 Submission

## Student Details

- **Name:** Saurabh Mokashi
- **NetID:** sdm8570
- **Course:** CS-GY 9223 A – Introduction to Blockchain and Distributed Ledger Technology
- **Network:** Ethereum Sepolia
- **Chain ID:** 11155111

## Deployed Smart Contracts

| Contract | Address |
|---|---|
| MockUSDC | `0x279E2Be77667A80C3ddDCeB5d4e83c283C15B0AB` |
| LandToken | `0x8f21a1Ac7fBb8beCE17627d14FFF0AA1C7DFebb5` |
| LandPool | `0x738541b366Efe82848dA81C97c85d579D0379b2e` |

## Deployment Transactions

- [MockUSDC Deployment](https://sepolia.etherscan.io/tx/0xb3f942ee1c5f97986b1cf4de9aec7a38d08ace7db7a033410e08caf9d11ea23a)
- [LandToken Deployment](https://sepolia.etherscan.io/tx/0x7250e6fff49177c643c349e7d11cd0967675368dbd53f14f0d2c46c1e2350403)
- [LandPool Deployment](https://sepolia.etherscan.io/tx/0xbf9a91218fc6f248acd8a329610030e4a95f30158e7090abf6a524db53b5f297)

## Demonstration Transactions

- [Initialize Liquidity Pool](https://sepolia.etherscan.io/tx/0x5db9efeae0bc8017eff5613cc9b3c5e2199e2b71ed6dbe99848f1d0cc81cd422)
- [Request 100 Mock USDC](https://sepolia.etherscan.io/tx/0x92849a2203b7aa275c84dbb7dab32a34fb7da9585df7c5d01047883e695213df)
- [Approve Mock USDC](https://sepolia.etherscan.io/tx/0x5ec2d66f008341d5cf0c8c2364cb0b54e351cc90d4deb7577f485297adc940ff)
- [Buy 20 LAND](https://sepolia.etherscan.io/tx/0x4a4e93c8143dd1ed83e84e0879a98237373341eee3f796c4d33180751bfd025b)
- [Advance 5 Years](https://sepolia.etherscan.io/tx/0x15eca829e602fba22e42c86b68a2f35d9b5856ff565969804263f4d57e19417e)
- [Approve LAND](https://sepolia.etherscan.io/tx/0x94b9493590707db58a14fa4b6530cadfdb88c2967cf6b29c12abb420a4a7563a)
- [Sell 20 LAND](https://sepolia.etherscan.io/tx/0x2a9bd4fd5dd64c9450a196bf32fe7f217e34d012d80174b83b62e1f330b106b5)

## Implementation

Completed all required smart contract operations, including one-time token minting, liquidity initialization, USDC requests, LAND purchases and sales, admin permissions, simulation advancement, and balance and allowance validation.

The provided frontend was also updated to display the liquidity pool's actual on-chain USDC and LAND reserves. These balances refresh automatically following confirmed transactions.

## Test Results

All 15 test scenarios were implemented and passed successfully.

| Metric | Result |
|---|---:|
| Total tests | 15 |
| Passed | 15 |
| Failed | 0 |
| Pending | 0 |

Solidity compiler: 0.8.28

## Demonstration Balance Progression

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---:|---:|---:|---:|
| Before initialization | 0 | 0 | 0 | 0 |
| Initialize liquidity | 0 | 0 | 1000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

## Explanation of Pool Reserves

The 100 mock USDC received from selling 20 LAND at Year 5 comes from the liquidity pool's existing USDC reserves, rather than newly minted tokens. The sale decreases the pool's USDC reserves from 920 to 820 and increases its LAND reserves from 80 to 100. The total token supplies remain unchanged throughout trading.

## Demonstration Video
https://drive.google.com/file/d/1fGnRqyy4z8Y1XzhiVYGUTy6rbaXF3FOs/view?usp=sharing
