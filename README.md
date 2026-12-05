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

---

# Submission

- **Name:** Meghana Zagabathuni
- **NetID:** mz4156
- **Deployment / student wallet:** [`0x206654Fbc3f2a6fa5523B88c6d153596252857eC`](https://sepolia.etherscan.io/address/0x206654Fbc3f2a6fa5523B88c6d153596252857eC)

## Contract addresses (Ethereum Sepolia)

| Contract | Address | Deployment transaction |
|---|---|---|
| MockUSDC | [`0x8c49f6f38cf8EE8c25cAb3d36DE9F9A55a053c36`](https://sepolia.etherscan.io/address/0x8c49f6f38cf8EE8c25cAb3d36DE9F9A55a053c36) | [0xf2415038...3fb30895](https://sepolia.etherscan.io/tx/0xf241503816f67cbb07fe7997c4f0906d12786810431ce0618ef75d9c3fb30895) |
| LandToken | [`0x569cC96125B38A63De0Fed58b9022BD5A728F3c9`](https://sepolia.etherscan.io/address/0x569cC96125B38A63De0Fed58b9022BD5A728F3c9) | [0xd2dd0373...482d6036](https://sepolia.etherscan.io/tx/0xd2dd0373b60c60976cd62ee5180cc93301ca1ab874345ff1218b2b6c482d6036) |
| LandPool | [`0x189E706e238B1a8c6443a3F0051e94f5F320d176`](https://sepolia.etherscan.io/address/0x189E706e238B1a8c6443a3F0051e94f5F320d176) | [0x103c83cf...8ab6b3ac](https://sepolia.etherscan.io/tx/0x103c83cfec2f15d13c269deb577ee3668505ac56549a479299e6f2c18ab6b3ac) |

Pool wiring by the deployment script: MockUSDC `setPool` [0x4c2aff67...38728045](https://sepolia.etherscan.io/tx/0x4c2aff6741b619243fd9f614599c8da533c9533532039363327a69e338728045), LandToken `setPool` [0xddc33d35...339c826a](https://sepolia.etherscan.io/tx/0xddc33d3541007247543154532aeacfd7c499f231c6494d2b628ffefd339c826a).

## Demonstration transactions (Sepolia Etherscan)

| Step | Transaction |
|---|---|
| Initialize pool (Add USDC + LAND to pool) | [0x4e6a4975...47105c87](https://sepolia.etherscan.io/tx/0x4e6a4975baa915f08e8d5607f4b6b0711d1855fd348c137bcfbbed3047105c87) |
| Request 100 mock USDC | [0x0582f9e4...014c789a](https://sepolia.etherscan.io/tx/0x0582f9e4d29c78b6e4c73b4d77bb5b2a51f3ebf4297c9a4c532f5ba2014c789a) |
| Approve 20 mock USDC (buy approval) | [0x6f2a9b58...f10e1ed2](https://sepolia.etherscan.io/tx/0x6f2a9b58c80666ae4f1199f8dcdd05877d8769f11c7076b559f467c9f10e1ed2) |
| **Buy 20 LAND** | [0x634bb678...acfdc8af](https://sepolia.etherscan.io/tx/0x634bb67881c11100dd262536ea37972fbe170bc9f0c4bfb9e8bd936facfdc8af) |
| **Year change (Advance 5 Years)** | [0xac4f16f8...a23b1f55](https://sepolia.etherscan.io/tx/0xac4f16f8286a3a5b3d655723b11729b3dbf1ea8e1f5c856a8128d6d4a23b1f55) |
| Approve 20 LAND (sell approval) | [0xe5806f90...026e0094](https://sepolia.etherscan.io/tx/0xe5806f90813659128041a3168e4244671436caa7912162bc2172fc5a026e0094) |
| **Sell 20 LAND** | [0xbeea520d...0b163038](https://sepolia.etherscan.io/tx/0xbeea520dae01e891b7bc2e24c01fadd4e1512aed65765d788b670dee0b163038) |

## Demo video

- **Recording:** `Assignment3_demo_mz4156.mp4` (Also submitted separately as an MP4 file on Brightspace)
  

https://github.com/user-attachments/assets/d8170f93-d41d-4909-9413-d66a761c9cb4



## Observed balances during the demonstration

All USDC amounts are mock USDC. These are the wallet and pool balances shown in the app during the recording (the app was customized to display the pool's reserves next to the wallet).

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---:|---:|---:|---:|
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

Returning to the Year 0 view afterwards only changed the displayed (historical) quote; the on-chain year stayed 5 and the balances stayed 180 mock USDC / 0 LAND.

## Where the 100 mock USDC for the sale comes from

The 100 mock USDC paid for the sale comes from the pool's own mock USDC reserves; no new USDC is minted, since the total supply stays fixed at 1,000. When I sold 20 LAND at Year 5, the pool took back the 20 LAND (its LAND reserve went from 80 to 100) and paid out 20 × 5 = 100 mock USDC, so its USDC reserve fell from 920 to 820. Overall the pool funded my 80 mock USDC profit: I bought at 1 mock USDC per LAND and sold at 5.

## Test results

`npm test` output (all 15 scenarios in `test/LandPool.ts`):

```
> hardhat test

Running node:test tests

  LandPool assignment tests
    ✔ starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity
    ✔ validates constructor addresses; only admin can bind each token to a nonzero pool contract, once
    ✔ only the configured pool can mint each fixed supply once; arbitrary callers cannot mint
    ✔ only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty
    ✔ if either initial mint fails, both supplies and liquidityInitialized roll back
    ✔ requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply
    ✔ requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year
    ✔ rejects zero/excess reserve requests, non-admin requests, and requests before initialization
    ✔ allows requesting exactly the available reserve; a later request fails without changing balances
    ✔ buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances
    ✔ rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves
    ✔ failed buys AND sells leave every wallet/pool token balance unchanged
    ✔ only admin advances once: year 5 and price 5 * 10**6; token balances unchanged
    ✔ rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization
    ✔ sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND

  15 passing (15 nodejs)
```
