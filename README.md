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

## Assignment 3 submission

**Student** — Kristie Lee (`kcl7485`)

### Sepolia deployment

| Contract | Address | Deployment transaction |
| --- | --- | --- |
| Mock USDC | [`0xEFc6DEF8d26B64aB223dd67faA8c85673df3C7c9`](https://sepolia.etherscan.io/address/0xEFc6DEF8d26B64aB223dd67faA8c85673df3C7c9) | [Deploy Mock USDC](https://sepolia.etherscan.io/tx/0x3ad48c4312ce7cc3abdada7e01dbb07d4c08d81da116346fe3cac60686744bef) |
| LAND | [`0xF5a67a6213cE5030Dd13094a50eb8515154E5DC2`](https://sepolia.etherscan.io/address/0xF5a67a6213cE5030Dd13094a50eb8515154E5DC2) | [Deploy LAND](https://sepolia.etherscan.io/tx/0x1714fd909d16611a2d2565a66b2143982064def749abdc61d8211b0a48187e90) |
| LandPool | [`0x0Da5De68Da350839Fc742B10593102315c858D70`](https://sepolia.etherscan.io/address/0x0Da5De68Da350839Fc742B10593102315c858D70) | [Deploy LandPool](https://sepolia.etherscan.io/tx/0x5c35b45ede92fdcacafc1f8fabad2fabb993221777842decf05446ef9e60f141) |

### Test results

`npm run compile` succeeded and `npm test` reported **15 passing** on Node.js 26.7.0.

### Sepolia demonstration

| Step | Wallet mock USDC | Wallet LAND | Pool mock USDC | Pool LAND |
| --- | ---: | ---: | ---: | ---: |
| Initialize liquidity | 0 | 0 | 1,000 | 100 |
| Request 100 mock USDC | 100 | 0 | 900 | 100 |
| [Buy 20 LAND at Year 0](https://sepolia.etherscan.io/tx/0xdac0a13c716c5052d288583539d60b715a0d33f9d7bb4164b28783d1198e7f55) | 80 | 20 | 920 | 80 |
| [Advance to Year 5](https://sepolia.etherscan.io/tx/0xe90363bebad168973ad0caae444dbd6bf53350f4b864cb70f4234b9368b4e736) | 80 | 20 | 920 | 80 |
| [Sell 20 LAND at Year 5](https://sepolia.etherscan.io/tx/0xa0525999734dab0bd7343ac58daf8887dd211513abb18f43a1df0f2cfeb104ab) | 180 | 0 | 820 | 100 |

**Recording** — [Watch the end-to-end Sepolia demonstration on Google Drive](https://drive.google.com/file/d/1FtMJsodxZzQEx9M0l-2_0FYhtM-ky_eW/view?usp=sharing).

### Sale proceeds

The pool pays the seller 100 mock USDC from its existing reserves for 20 LAND at 5 mock USDC each. During that sale, the pool's mock USDC balance drops from 920 to 820 and its LAND balance rises from 80 to 100.
