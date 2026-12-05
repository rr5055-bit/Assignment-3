# Assignment 3 - LAND Token Exchange

**Name:** Shyamak Danavale
**NetID:** ssd9850
**Network:** Ethereum Sepolia
**Demo video:** [Google Drive recording](https://drive.google.com/file/d/1KUWBoiMOmplDMHsb_OGkDRlbBEJcDfIb/view?usp=sharing)

A two-token trading simulation on Sepolia. Mock USDC (6 decimals) and LAND (0 decimals) are created once inside a liquidity pool. LAND is bought at 1 mock USDC per token in Year 0 and sold at 5 mock USDC per token after the admin advances the simulation to Year 5.

## Deployed contracts

| Contract | Address | Deployment transaction |
|---|---|---|
| MockUSDC | [`0x6A727efc8B38C466E2c99f7e64FddC782776B05f`](https://sepolia.etherscan.io/address/0x6A727efc8B38C466E2c99f7e64FddC782776B05f) | [`0x75c9b834…`](https://sepolia.etherscan.io/tx/0x75c9b834999f4b34a1ed2f5a792e43d4adecd51d7cc424047c7f310f2d30f631) |
| LandToken | [`0x01bE6cf0C85c3a36E61a18ff3E55B3018F4cD74d`](https://sepolia.etherscan.io/address/0x01bE6cf0C85c3a36E61a18ff3E55B3018F4cD74d) | [`0xecfc157c…`](https://sepolia.etherscan.io/tx/0xecfc157c77e8c343ce3dc54657c9ea2e92e801b116c6fd23b5484bd024701620) |
| LandPool | [`0xAaDa7309300004186638fF643eC5A9A6f54cA961`](https://sepolia.etherscan.io/address/0xAaDa7309300004186638fF643eC5A9A6f54cA961) | [`0xf6487827…`](https://sepolia.etherscan.io/tx/0xf6487827e09267b2189b5bba9ed8cb48dc8e1c33910f00bb36633bcd33c80395) |

Pool wiring: [MockUSDC `setPool`](https://sepolia.etherscan.io/tx/0x978d8c638fb3e8563a1b3f9337d21db795d735ec1f53156e54e799731ce22daa) · [LandToken `setPool`](https://sepolia.etherscan.io/tx/0x19b58c83370eeea8acda3497fe249517c05f9d9e7fea7270ab8d6a69ca4e1506)

Admin / student wallet: `0x816938C96D10C6C2530F53D927E92b31b65E8253`

## Demonstration transactions

| Step | Sepolia Etherscan |
|---|---|
| Initialize liquidity | [`0xfbb4925f…`](https://sepolia.etherscan.io/tx/0xfbb4925f6c509ff1e9d36da99c6b8584ef1f3b2853e17aa91fa3605fe3ff9564) |
| Request 100 mock USDC | [`0x36d7d574…`](https://sepolia.etherscan.io/tx/0x36d7d574b8511b10a0a39d5e81174fbeb3585ad535303c4ae14308964beed4e7) |
| Approve 20 mock USDC | [`0xd7d071c6…`](https://sepolia.etherscan.io/tx/0xd7d071c6cb82327932650b5ac0cc00f8e619c96f927d18c1834dacfa31ea50d5) |
| **Buy 20 LAND** | [`0x3c8f72f9…`](https://sepolia.etherscan.io/tx/0x3c8f72f9f73a1d92762d2edf17230ab253592f772b2bb0256191fc8883abfe9b) |
| **Year change (Year 0 → Year 5)** | [`0xd313cd12…`](https://sepolia.etherscan.io/tx/0xd313cd12db7eb1dd2a5b8eb3ddeef30ef7e8e4712aeb67bea4d8be729b5c4d01) |
| Approve 20 LAND | [`0x2cb5949f…`](https://sepolia.etherscan.io/tx/0x2cb5949f182b4b7efdc040c4ebe62185ee8cb2fb7e18da2b27af4e951d9319b9) |
| **Sell 20 LAND** | [`0x2e71b1e5…`](https://sepolia.etherscan.io/tx/0x2e71b1e5365fe975fcb6dd19ae267fda655f55dab40bcbf3f313cf1b2c2c4e57) |

MetaMask sent these through its smart-account delegation contract (`0xdb9B…47dB3`), so Etherscan shows that address in the "To" field. Each transaction's **Logs** tab shows the matching event emitted by the LandPool contract (`LiquidityInitialized`, `UsdcRequested`, `Bought`, `YearAdvanced`, `Sold`).

## Observed balances

Balances shown in the app during the recording (all USDC amounts are mock USDC):

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---:|---:|---:|---:|
| Before initialization | 0 | 0 | 0 | 0 |
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

The final on-chain state matches: Year 5, price 5 mock USDC per LAND, wallet 180 / 0, pool 820 / 100. The "Return to Year 0" historical view showed the Year 0 price without changing the on-chain year or any balance.

## Where the 100 mock USDC for the sale comes from

The 100 mock USDC paid for the sale comes entirely from the pool's existing reserves: the 900 left after the 100 USDC request, plus the 20 USDC paid when the 20 LAND were bought, for 920 in total. No new USDC is minted at Year 5. The pool sends 100 USDC out and takes the 20 LAND back, so its reserves go from 920 USDC / 80 LAND to 820 USDC / 100 LAND. Across the whole simulation the pool ends 80 USDC lower, because it sold LAND at 1 USDC and bought it back at 5 USDC.

## Test results

`npm test`: 15 passing, 0 failing.

```
LandPool assignment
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

## Implementation notes

- **MockUSDC / LandToken:** reject a zero admin; start with zero supply; `setPool` is admin-only, needs a nonzero contract address and can be set once; `mintInitialSupply` can only be called by that pool, once, and mints exactly 1,000 × 10⁶ base units of mock USDC or 100 LAND to the pool.
- **LandPool:**
  - The constructor rejects zero addresses and identical token addresses.
  - `initializeLiquidity` is admin-only, Year 0 only and runs once. Both mints happen in one transaction, so a failure in either rolls back both supplies and the flag.
  - `requestUsdc` is admin-only, works after initialization in either year, transfers from reserves (never mints) and cannot exceed the pool's balance.
  - `pricePerLand` returns 1 × 10⁶ at Year 0 and 5 × 10⁶ at Year 5, in USDC base units per whole LAND, which accounts for the 6 vs 0 decimals.
  - `buy` works only at Year 0 and `sell` only at Year 5. Both check the amount, balances, allowances and reserves, and move both tokens atomically with SafeERC20.
  - `advanceFiveYears` is admin-only, runs once and moves no tokens.
- **Frontend:** added a "Pool reserves" card next to the wallet card so the pool's mock USDC and LAND balances are visible at every step. It refreshes after each transaction.
- **Hardhat config:** set a fixed `gasPrice` for Sepolia. The automatic fee estimate suggested a priority fee of a few wei, which left deployment transactions pending indefinitely.

## Running locally

```bash
nvm use
npm i
cp .env.example .env   # fill in SEPOLIA_RPC_URL and SEPOLIA_PRIVATE_KEY
npm run compile
npm test
npm run deploy:sepolia # then set VITE_POOL_ADDRESS in .env
npm run dev
```
