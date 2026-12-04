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

## Sepolia demonstration

Lingxin Wang (lw3688)

Recording: `屏幕录制 2026-12-03 172534.mp4` (2 min 48 s)

Local Hardhat tests: 15 passing.

### Deployed contracts

| Contract | Sepolia address |
| --- | --- |
| LandPool | [0x8f9477e444feb55b991eeb0a466445a8fd8b74d1](https://sepolia.etherscan.io/address/0x8f9477e444feb55b991eeb0a466445a8fd8b74d1) |
| MockUSDC | [0x867539067e543CA6D9c951659C295787503e715c](https://sepolia.etherscan.io/address/0x867539067e543CA6D9c951659C295787503e715c) |
| LandToken | [0x23f5b585d2031dda2f4646fccfdb3843fe6884fa](https://sepolia.etherscan.io/address/0x23f5b585d2031dda2f4646fccfdb3843fe6884fa) |

### Recorded wallet balances

| Video time | Step | Mock USDC | LAND |
| --- | --- | ---: | ---: |
| 0:28 | Pool initialized | 0 | 0 |
| 0:50 | Received 100 mock USDC | 100 | 0 |
| 1:18 | [Bought 20 LAND at 1 mock USDC each](https://sepolia.etherscan.io/tx/0x2c865db12fcf178f209a27dc811fe0b5ca4fd9aa309515515e7ed7e6d3dc804e) | 80 | 20 |
| 1:50 | [Advanced to Year 5](https://sepolia.etherscan.io/tx/0xe7738807a93593efe2a41ef11ec812575ba1f405d7b1ada86c78e783c4de350d) | 80 | 20 |
| 2:31 | [Sold 20 LAND at 5 mock USDC each](https://sepolia.etherscan.io/tx/0xe304c9298fac8232c91af6b90b123f590f8695444bd7487cea86ccb4e282445f) | 180 | 0 |
| 2:35 | Viewed the historical Year 0 price | 180 | 0 |

Advancing to Year 5 raised the price of one LAND from 1 to 5 mock USDC without moving tokens. The purchase added 20 mock USDC to the pool and removed 20 LAND, while the sale returned 20 LAND to the pool and paid out 100 mock USDC. Selecting historical Year 0 displayed the earlier price locally without writing to the chain, so the on-chain year stayed at 5 and the wallet still held 180 mock USDC and 0 LAND.
