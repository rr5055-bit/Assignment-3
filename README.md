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

## Submission

- **Name:** CJ Thomas
- **GitHub:** [cedricsthomasjr](https://github.com/cedricsthomasjr)
- **NetID:** cst9351
- **Branch:** `students/CJ-Thomas`
- **Demo video:** https://drive.google.com/file/d/1_0gDDDEaUTbsi14ZGA0wMk1IwgBifLNa/view?usp=sharing

### Sepolia contracts

Filled in after deployment. The frontend reads token addresses from the pool.

| Contract | Address | Etherscan |
| --- | --- | --- |
| Mock USDC | `0x6c86b3C933d3Fc7cb84A3e390D8bA1d2Cf0e6047` | https://sepolia.etherscan.io/address/0x6c86b3C933d3Fc7cb84A3e390D8bA1d2Cf0e6047 |
| LAND | `0x904884bd218E059b21449521f0a7a1Bf9Ee5134D` | https://sepolia.etherscan.io/address/0x904884bd218E059b21449521f0a7a1Bf9Ee5134D |
| LandPool | `0x2dE1B5580F84148e3A6A4D2757b03Ac2B5058602` | https://sepolia.etherscan.io/address/0x2dE1B5580F84148e3A6A4D2757b03Ac2B5058602 |

Admin wallet: `0x7D0673514c076b9bce16C8dfE985b76F62438bBD`

Pool wiring transactions:

- Mock USDC `setPool`: https://sepolia.etherscan.io/tx/0x10c647b76d72ff33654dd0ed5b06cf9bd65a8aac0405940f2debf6abf1904d5a
- LAND `setPool`: https://sepolia.etherscan.io/tx/0xc2f14d42ee457a24ee88fda6f01ba69d75015ea97668d47ac38b16de4cd52f24

### Demonstration transactions

| Step | Transaction | Etherscan |
| --- | --- | --- |
| Request 100 mock USDC | `0x6b4cbc4b039b18cae003a014b8a383785a039925cd366b89e2a61ebef2d52056` | https://sepolia.etherscan.io/tx/0x6b4cbc4b039b18cae003a014b8a383785a039925cd366b89e2a61ebef2d52056 |
| Approve mock USDC | `0xac367398d723e4132a921580f3798858440ded4e28fd76e6d53b6f0307b0311c` | https://sepolia.etherscan.io/tx/0xac367398d723e4132a921580f3798858440ded4e28fd76e6d53b6f0307b0311c |
| Buy 20 LAND | `0xd4220a5fbecf952223775a76875760493855d95c23d10dc338c0545b7bfc8914` | https://sepolia.etherscan.io/tx/0xd4220a5fbecf952223775a76875760493855d95c23d10dc338c0545b7bfc8914 |
| Advance 5 years | `0x3ab342f43ecfe40acd5d57e6b9d0fc6c575cb8fe94176dbcce13ca011dcc930c` | https://sepolia.etherscan.io/tx/0x3ab342f43ecfe40acd5d57e6b9d0fc6c575cb8fe94176dbcce13ca011dcc930c |
| Approve LAND | `0x593c4bc2c04f6302d8ac8cd9d59b68dce6dcdc0515a12dbcb1f6abeaf534c584` | https://sepolia.etherscan.io/tx/0x593c4bc2c04f6302d8ac8cd9d59b68dce6dcdc0515a12dbcb1f6abeaf534c584 |
| Sell 20 LAND | `0x62a8936227141458630c64223a97d121a14d4c5d887bc79bb92d0c773a1f5282` | https://sepolia.etherscan.io/tx/0x62a8936227141458630c64223a97d121a14d4c5d887bc79bb92d0c773a1f5282 |

### Tests

`npm test` passed locally with 15 tests in `test/LandPool.ts` before deployment. The Sepolia demonstration used the transactions above. On-chain transfers match the assignment table: the request moved 100 mock USDC from the pool to the wallet, the purchase moved 20 mock USDC to the pool and 20 LAND to the wallet, advancing the year moved no tokens, and the sale returned 20 LAND to the pool and paid 100 mock USDC to the wallet.

Balances read from Sepolia after the sell:

| Account | Mock USDC | LAND |
| --- | --- | --- |
| Wallet `0x7D0673514c076b9bce16C8dfE985b76F62438bBD` | 180 | 0 |
| Pool `0x2dE1B5580F84148e3A6A4D2757b03Ac2B5058602` | 820 | 100 |

The on-chain year is 5 and the price is 5 mock USDC per LAND. Total supply remains 1,000 mock USDC and 100 LAND.

### Where the sale payment comes from

The 100 mock USDC paid for the sale is transferred from the pool's existing reserve, not minted. Initialization creates that reserve once: 1,000 mock USDC and 100 LAND. Requesting 100 mock USDC leaves the pool with 900. Buying 20 LAND pays 20 mock USDC back into the pool, so it holds 920 mock USDC and 80 LAND. Advancing five years changes only the price. Selling 20 LAND returns those tokens and pays 100 mock USDC out of the 920, leaving the pool with 820 mock USDC and 100 LAND and the wallet with 180 mock USDC and 0 LAND.

## Deliverables

- The **pull request URL** for your completed work.
- An **end-to-end demonstration recording**, submitted as an MP4 file or an accessible video link. Follow the recording requirements in the assignment PDF.
