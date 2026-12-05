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

## Submission

- Name: Jimin Park
- NetID: jp8532
- Branch: `students/Jimin_Park`

### Deployed contracts (Ethereum Sepolia)

| Contract | Address | Deployment transaction |
| --- | --- | --- |
| MockUSDC | [`0xF605A9eC00bbE430C593e05Bcf81000Fe664963f`](https://sepolia.etherscan.io/address/0xF605A9eC00bbE430C593e05Bcf81000Fe664963f) | [Deployment](https://sepolia.etherscan.io/tx/0x154524c276d0988d747f62f48afd0f7d25283ec1a7f661b5eda744bbbb897114) |
| LandToken | [`0x3BB789704AEaB1843b53b24692390050F937644d`](https://sepolia.etherscan.io/address/0x3BB789704AEaB1843b53b24692390050F937644d) | [Deployment](https://sepolia.etherscan.io/tx/0xb86452af4001251b4a8169aa82aa6a5cefb3126f6a74d7d8ad2f0d91a9750df3) |
| LandPool | [`0x8C244A6b73E8064a2d6449bA17a4c6b92aA6A338`](https://sepolia.etherscan.io/address/0x8C244A6b73E8064a2d6449bA17a4c6b92aA6A338) | [Deployment](https://sepolia.etherscan.io/tx/0x25687876dbfe48f08f603b414913810c7297f9baa9056a983a54e32a9604690f) |

The two pool bindings are [MockUSDC setPool](https://sepolia.etherscan.io/tx/0xd077a33bba30e8ba99c5644cd9ccd1f2298adc9c1bb8ba585375485c6e90ca9a) and [LandToken setPool](https://sepolia.etherscan.io/tx/0x98047c0da02b1bef0f3ef462ac1e55770146fa3b92e31acfa525d8ea4a6bf485).

### Demonstration transactions

| Step | Sepolia Etherscan link |
| --- | --- |
| Initialize pool | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0xb053a8915e1ae832cefd6bee28db4139257d8108f42dbd28efee8e7edf287056) |
| Request 100 USDC | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0x06962eeac4e55f361550551bcc30843c3a10be58467c9a71a150f222b638449f) |
| Approve mock USDC | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0xcdb5db218cffcec6fa343508287a1fdc0080463b12114be1e5afebaf8086dbf1) |
| Buy 20 LAND | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0x627c53a61916def8abef5c8c5387b7e7e1bcab3a909d5c6a415e62f62f27ae6f) |
| Advance five years (year change) | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0xea29a47d47b3a5ef287ec43eaebe3d1f17109af7c1cc5bdfc0aed96bb4dbaa25) |
| Approve LAND | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0xd703ba5d1d159171bbbac0cb7533f4547e2956efab9275b03b80c13c29013d6f) |
| Sell 20 LAND | [Sepolia Etherscan](https://sepolia.etherscan.io/tx/0x3b9d8ee912569dccc811f11e675d9134fc9deb8d65e775ec274c69f980a3d7b4) |

### Demo video

`LAND-Token-Exchange-Sepolia.mp4` (MP4)

The video joins two recordings from the same Sepolia deployment. The first shows the transactions through the sale. The second shows the final balances, the historical view, and the return to the current view. The recorder stopped between the two segments.

### Balances observed during the demonstration

All USDC amounts are mock USDC.

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
| --- | --- | --- | --- | --- |
| Initialize pool | 0 | 0 | 1000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

The historical view showed Year 0 and the Year 0 price. The on-chain year stayed at 5 and both sets of balances stayed at the final row. Returning to the current view showed Year 5 and the price of 5 mock USDC per LAND.

### Where the 100 mock USDC paid for the sale comes from

The 100 mock USDC is paid out of the pool's existing reserves; nothing is minted at sale time. 20 of it is the mock USDC I paid when buying the 20 LAND at Year 0, and the other 80 comes from the liquidity created when the pool was initialized. The pool's reserves therefore move from 920 mock USDC / 80 LAND to 820 mock USDC / 100 LAND: it gets all 100 LAND back but ends 80 mock USDC below the 900 it held before the trade, which is exactly my gain (100 to 180).

### Test results

Verified locally on macOS with `npm run compile` and `npm test` (15 passing, 0 pending, 0 failing).

```
    ✔ starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity (229ms)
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

### Implementation notes

- `MockUSDC` / `LandToken`: zero admin rejected; `setPool` is admin-only, one-time, and requires a nonzero address that has contract code; `mintInitialSupply` is callable only by the bound pool, exactly once, for a fixed amount (1,000 * 10^6 base units / 100 whole LAND).
- `LandPool`: `initializeLiquidity` sets the flag and calls both mints in one transaction, so a failing mint rolls everything back. `pricePerLand` returns mock USDC base units per whole LAND (1e6 at Year 0, 5e6 at Year 5); since LAND has 0 decimals, the payment is `landAmount * pricePerLand()` with no further scaling. `buy` is Year 0 only and `sell` is Year 5 only, both using SafeERC20 so either leg failing reverts the whole swap.
