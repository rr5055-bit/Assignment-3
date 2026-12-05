# Assignment 3 - LAND Token Exchange

## Submission

Peter Ye · NYU NetID `jy3991`

[Watch the LAND Exchange dApp demonstration on Google Drive](https://drive.google.com/file/d/1zzEOHn4jX0IWhSmLRxLvjZUS6yn-7En_/view?usp=sharing)

The LAND Exchange dApp took longer than expected to respond during the recording. **Please watch through the final minute.**

### Public contracts on Ethereum Sepolia

| Contract | Address | Deployment transaction |
|---|---|---|
| Mock USDC | [0xd3CDE9CF08c6bbAbFE090464fBDfF7DE07E52649](https://sepolia.etherscan.io/address/0xd3CDE9CF08c6bbAbFE090464fBDfF7DE07E52649) | [Deploy Mock USDC](https://sepolia.etherscan.io/tx/0xccebb67d93d57a469f39d69788abc869e6a35097f524803934f173a703b9c1a9) |
| LAND | [0xe65418EBE14Ee7E9ADD2ACfB1095432c3BF7125D](https://sepolia.etherscan.io/address/0xe65418EBE14Ee7E9ADD2ACfB1095432c3BF7125D) | [Deploy LAND](https://sepolia.etherscan.io/tx/0xb013fba743ee28b30bfd41d47134e577be70b1f5ff7b7ac0ef8e27769266441a) |
| LandPool | [0x58004EE02012d75d7D0C2f48E671Edcbdf9f4916](https://sepolia.etherscan.io/address/0x58004EE02012d75d7D0C2f48E671Edcbdf9f4916) | [Deploy LandPool](https://sepolia.etherscan.io/tx/0x61391f22d8efb675c8dec848135dda7d7831b7054521b284bf908f8fad2766b8) |

### Demonstration transactions

- [Buy 20 LAND for 20 mock USDC](https://sepolia.etherscan.io/tx/0xa96866fd3dacde4aff853069fb5435b609f8d096b4ec254a7d82d381f74e579d)
- [Advance from Year 0 to Year 5](https://sepolia.etherscan.io/tx/0xe043f08c64b0a091633adc409ce8c4a35b1bd6e01800b9ef71facb82da269da3)
- [Sell 20 LAND for 100 mock USDC](https://sepolia.etherscan.io/tx/0xdbe8c2ae4f5245df4dab0caa59cc93d315a43057bfde2c5d4b6822e76cb38fd6)

### Test results and demonstration balances

All 15 Hardhat tests passed with Solidity 0.8.28.

| Confirmed stage | Wallet mock USDC | Wallet LAND | Pool mock USDC | Pool LAND |
|---|---:|---:|---:|---:|
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 mock USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

At Year 5, the pool paid 100 mock USDC from its existing reserves for the 20 LAND I returned at 5 mock USDC each. The sale reduced the pool’s mock USDC balance from 920 to 820 and restored its LAND balance from 80 to 100.

## Assignment overview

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
