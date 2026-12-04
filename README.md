# Assignment 3 - LAND Token Exchange

**Name:** Kat Wongsrisoontorn  
**NetID:** pw2313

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

## Public Contract Addresses

- Mock USDC: 0xDE60fe0Dd96299CA0d2057E4dc65904c68642939
- LAND: 0x3439efaC7768bc3489676160C203a8d1AeAAFaAE
- LandPool: 0xE011D2f0F682C060b7a7B6e2ECc3765007C5d622

## Deployment Transaction Hashes

- Mock USDC: 0x834ec3c7b7ff9a5074cb5f1711f2bfb5d7ad0831b6581fc11c4319b3bf168fa2
- LAND: 0x7b98f820db003d20d8a516c09bd51dc00a3a04e8793fcab9abb3f4208a6dc7de
- LandPool: 0xf5d0d2c67216636e424f48f12f7f27a6a7fe4ee6648a2781f1cb316edbd526c5

## Sepolia Etherscan Links

- Buy LAND: https://sepolia.etherscan.io/tx/0x603a01a9c431f3c23fc564064f86fcff391dd24c692b002321095762ed819b20
- Advance 5 Years: https://sepolia.etherscan.io/tx/0xd6968556cea174454d96410c87d5fcc1c49b3fb01ac97c9fcd03b84f912f5313
- Sell LAND: https://sepolia.etherscan.io/tx/0x32f562fae4cdb136de833043095a9073760e74d3441aab1e5b091badcfed4550

## Demo Video

https://youtu.be/qBF5kY3kAVk

## Test Results

All 15 test scenarios passed.

![Test Results](screenshots/test-results.png)

## Observed Balances

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---:|---:|---:|---:|
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

All USDC amounts refer to mock USDC.

## Explanation

The pool initially holds 1,000 mock USDC, which decreases to 900 after the wallet requests 100 mock USDC and increases to 920 after the purchase of 20 LAND. The 100 mock USDC paid for the sale at Year 5 comes from these existing reserves. After the sale, the pool's USDC balance decreases from 920 to 820, while its LAND balance increases from 80 to 100.
