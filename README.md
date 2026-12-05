# Assignment 3 - LAND Token Exchange

Build a two-token trading simulation on Ethereum Sepolia using Solidity, Hardhat, Alchemy, and MetaMask. The frontend and deployment setup are provided.

Read the **assignment instructions PDF** for the full requirements, setup details, and demonstration steps.

## High-level steps

1. Fork this repository, clone your fork, and create a branch for your submission.
2. Install the dependencies and configure your Alchemy Sepolia endpoint and test-wallet credentials in `.env`.
3. Complete the smart contract TODOs and the pending tests, then compile and run the tests.
4. Deploy the contracts to Sepolia (`npm run finish:pre-recording` after `.env` has Alchemy + gas — see `PRE_RECORDING.md`). Add the printed pool address to `.env` as `VITE_POOL_ADDRESS`.
5. Start the provided frontend, connect your deployment wallet, and complete the demonstration described in the assignment PDF.
6. Push your completed work to your fork and open a pull request to the original repository.

Use a dedicated test wallet funded with Sepolia ETH for gas. Keep `.env` and your private keys out of Git and your recording.

## Submission

- Name: Quang Nguyen
- NetID: qhn210
- Demo video: [Google Drive recording](https://drive.google.com/file/d/1odJIpxW3-0FAhByCEznhzeBZNHNNAgLZ/view?usp=sharing)

### Sepolia contracts

Fill these in from `npm run deploy:sepolia`. The script prints the pool address and writes `frontend/public/deployment.json`.

| Contract | Address | Etherscan |
| --- | --- | --- |
| Mock USDC | `0x2102353c5973c37FEbA756bE916fe48371Fa746d` | https://sepolia.etherscan.io/address/0x2102353c5973c37FEbA756bE916fe48371Fa746d |
| LAND | `0xb7597CC6f24B44ddf1f0Eb764c0E0d6c3967534E` | https://sepolia.etherscan.io/address/0xb7597CC6f24B44ddf1f0Eb764c0E0d6c3967534E |
| LandPool | `0x97E075F5dB79E83C8144d5b2b5e0E0Cd809cd780` | https://sepolia.etherscan.io/address/0x97E075F5dB79E83C8144d5b2b5e0E0Cd809cd780 |

### Demonstration transactions

| Step | Transaction | Etherscan |
| --- | --- | --- |
| Buy 20 LAND | `0x38f57cda8d6cdfb89b4440ac63ba467938f3f118da55c2409d4c2f5da13be248` | https://sepolia.etherscan.io/tx/0x38f57cda8d6cdfb89b4440ac63ba467938f3f118da55c2409d4c2f5da13be248 |
| Advance 5 years | `0x9a334efcb865d9d95ddc9f47756b63cf8c5d6c2149cc099ea536d0467166f1b7` | https://sepolia.etherscan.io/tx/0x9a334efcb865d9d95ddc9f47756b63cf8c5d6c2149cc099ea536d0467166f1b7 |
| Sell 20 LAND | `0x43e61566f03ae3011daa2eab7c26691d89c47ee9a24e63312e18315a05cb54a1` | https://sepolia.etherscan.io/tx/0x43e61566f03ae3011daa2eab7c26691d89c47ee9a24e63312e18315a05cb54a1 |

Additional demo transactions (from recording): [initialize liquidity](https://sepolia.etherscan.io/tx/0x79936a70d96df3af9f744d1c447cc9e1c95e567e140c3c0bfd8c8fa98ca20370), [request mock USDC](https://sepolia.etherscan.io/tx/0xe8da54b49349467fd857e87d594c4e1230a4e9852a401d05b73a62a7d639ffae), [approve mock USDC](https://sepolia.etherscan.io/tx/0x80c9ff1c4a832910491353bf1cf1a5f445b3e3c16620af2418817cf26bc38d30), [approve LAND](https://sepolia.etherscan.io/tx/0x444bd318604c496a81a3f24b8d376354014fa57ed39f6e7720511e851b0b28f3).

### Tests

`npm test` — 15 passing. The suite covers initial state, admin-only setup, one-time minting, mint rollback, USDC requests, Year 0 buys, the Year 5 price change, and sells, including the failure cases that must leave balances unchanged.

### Balances observed in the demo

Same as the assignment table (wallet / pool mock USDC and LAND): initialize 0/0 and 1000/100 → request 100/0 and 900/100 → buy 80/20 and 920/80 → advance 80/20 and 920/80 → sell 180/0 and 820/100.

### Balances observed by the tests

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
| --- | ---: | ---: | ---: | ---: |
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

The 100 mock USDC paid for the sale already sat in the pool; the sale does not mint new tokens. Buying 20 LAND moved 20 mock USDC into the pool, taking its reserve from 900 to 920. Selling those 20 LAND at the Year 5 price of 5 mock USDC each pays 100 mock USDC out of that reserve, so the pool falls from 920 to 820 USDC while its LAND balance returns from 80 to 100.

## Deliverables

- The **pull request URL** for your completed work.
- An **end-to-end demonstration recording**, submitted as an MP4 file or an accessible video link. Follow the recording requirements in the assignment PDF.
