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
| MockUSDC | `TODO` | `TODO` |
| LandToken | `TODO` | `TODO` |
| LandPool | `TODO` | `TODO` |

### Demonstration transactions

| Step | Sepolia Etherscan link |
| --- | --- |
| Approve mock USDC | TODO |
| Buy 20 LAND | TODO |
| Advance five years (year change) | TODO |
| Approve LAND | TODO |
| Sell 20 LAND | TODO |

### Demo video

TODO: link or filename of the end-to-end recording.

### Balances observed during the demonstration

All USDC amounts are mock USDC.

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
| --- | --- | --- | --- | --- |
| Initialize pool | TODO | TODO | TODO | TODO |
| Request 100 USDC | TODO | TODO | TODO | TODO |
| Buy 20 LAND | TODO | TODO | TODO | TODO |
| Advance five years | TODO | TODO | TODO | TODO |
| Sell 20 LAND | TODO | TODO | TODO | TODO |

### Where the 100 mock USDC paid for the sale comes from

The 100 mock USDC is paid out of the pool's existing reserves; nothing is minted at sale time. 20 of it is the mock USDC I paid when buying the 20 LAND at Year 0, and the other 80 comes from the liquidity created when the pool was initialized. The pool's reserves therefore move from 920 mock USDC / 80 LAND to 820 mock USDC / 100 LAND: it gets all 100 LAND back but ends 80 mock USDC below the 900 it held before the trade, which is exactly my gain (100 to 180).

### Test results

`npm test` (15 passing, 0 pending, 0 failing):

```
    ✔ starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity (467ms)
    ✔ validates constructor addresses; only admin can bind each token to a nonzero pool contract, once (109ms)
    ✔ only the configured pool can mint each fixed supply once; arbitrary callers cannot mint
    ✔ only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty
    ✔ if either initial mint fails, both supplies and liquidityInitialized roll back (129ms)
    ✔ requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply
    ✔ requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year (82ms)
    ✔ rejects zero/excess reserve requests, non-admin requests, and requests before initialization
    ✔ allows requesting exactly the available reserve; a later request fails without changing balances
    ✔ buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances
    ✔ rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves
    ✔ failed buys AND sells leave every wallet/pool token balance unchanged (96ms)
    ✔ only admin advances once: year 5 and price 5 * 10**6; token balances unchanged
    ✔ rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization
    ✔ sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND
15 passing (15 nodejs)
```

### Implementation notes

- `MockUSDC` / `LandToken`: zero admin rejected; `setPool` is admin-only, one-time, and requires a nonzero address that has contract code; `mintInitialSupply` is callable only by the bound pool, exactly once, for a fixed amount (1,000 * 10^6 base units / 100 whole LAND).
- `LandPool`: `initializeLiquidity` sets the flag and calls both mints in one transaction, so a failing mint rolls everything back. `pricePerLand` returns mock USDC base units per whole LAND (1e6 at Year 0, 5e6 at Year 5); since LAND has 0 decimals, the payment is `landAmount * pricePerLand()` with no further scaling. `buy` is Year 0 only and `sell` is Year 5 only, both using SafeERC20 so either leg failing reverts the whole swap.
