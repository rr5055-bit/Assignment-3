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


## Student Submission

Name: Ming Kiu Ng

NetID: mn3939

Branch: students/mingkiung

Network: Ethereum Sepolia


### Test Results

- Solidity compilation: Successful
- Automated tests: 15 passing, 0 failing, 0 pending

### Deployed Contracts

- MockUSDC: 0x7eE3a8B1436826Aeca9DA64BC8dFf2F90F7c3A17
- LandToken: 0xe2072d06DbeA1206C2c5C408C9be67C112aA79B5
- LandPool: 0xd59B9666a102fd72550F00Bff2A9205ceF428316

### Sepolia Transaction Links

- Approve USDC: https://sepolia.etherscan.io/tx/0x6188aa8fca9f369186a4a429d31712960629c828e752eace719edc3078450306
- Buy 20 LAND: https://sepolia.etherscan.io/tx/0x517acbb48251b50bc2c78fce6b160bf5cd2b0676709062fbb8d669e146772706
- Advance Five Years: https://sepolia.etherscan.io/tx/0x3a93b0dc2c26e3620b1d0476f48e6884a7d881ecd6bb8cd0ca622043ece54697
- Approve LAND: https://sepolia.etherscan.io/tx/0xa966f876fe46c421a559d589fa883c573d24c8d4831e78b725f94c38d95f76db
- Sell 20 LAND: https://sepolia.etherscan.io/tx/0x4b75f97f6c019f7ee373ff8fe1743b2ba960f03a7e293f54d0e6766044b3f325

### Demonstration Balances

The following balance progression is calculated from the demonstrated transaction sequence. The wallet balances were shown in the frontend, while the pool balances are based on the initial liquidity and token transfers.

| Stage | Wallet mUSDC | Wallet LAND | Pool mUSDC | Pool LAND |
|---|---:|---:|---:|---:|
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 mUSDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

All USDC amounts refer to mock USDC.

### Historical View

After selling 20 LAND, the on-chain year and viewing year were both 5, and the price was 5 mock USDC per LAND.

Selecting **Return to Year 0** changed the viewing year to 0 and displayed the historical price of 1 mock USDC per LAND. The on-chain year remained 5, and all wallet and pool balances stayed unchanged.

Selecting **View current year** returned the viewing year to 5, with a price of 5 mock USDC per LAND. All balances remained unchanged.

### Explanation

The 100 mock USDC comes from the liquidity pool's existing reserves, not from newly minted tokens. When I sell 20 LAND, the pool transfers 100 mock USDC to my wallet, reducing its USDC reserves from 920 to 820. At the same time, the pool receives 20 LAND, increasing its LAND reserves from 80 to 100.

### Demo Video

https://www.youtube.com/watch?v=XnNLx4AAyZ4&themeRefresh=1
