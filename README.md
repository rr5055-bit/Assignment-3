# LAND Exchange - Assignment 3

**Name:** Irika Aggarwal  **NetID:** Ia2444

## Deployed contracts (Sepolia)
- LandPool: 0x5CEC9870042a941Ee3337A270EbBa0c1f3aFa891
- MockUSDC: 0xEb8d9Dc2EadD185e66D72A6efa3c49BfeA074D21
- LandToken: 0x596091c0369d86504725b7322d0F7Bfd14AB4694

## Demo transactions (Sepolia Etherscan)
- [Buy 20 LAND](https://sepolia.etherscan.io/tx/0xa51030698e39951fe8fd5f11b7c8bc5aeda424759036dcc8da26a038a3dd252d)
- [Advance five years](https://sepolia.etherscan.io/tx/0x8b7b6f356342254569a46ec497232fd23a8d48018135a6e4c674b830b7082d02)
- [Sell 20 LAND](https://sepolia.etherscan.io/tx/0xa9cbed77cf87d9de370e910f7d786ff8acc3b0580946d1ffbb9f37432e1d2a74)

## Demo video
[video](video/blchain1.mp4)

## Test results
15 passing:

npm test

> land-pool-assignment@1.0.0 test
> hardhat test

No contracts to compile

Running Solidity tests


Running node:test tests

  STUDENT TODOs - pending tests are NOT assignment completion
    ✔ starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity (258ms)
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

## Observed balances (mock USDC / LAND)
| Stage | Wallet | Pool |
|---|---|---|
| Initialize pool | 0 / 0 | 1,000 / 100 |
| Request 100 USDC | 100 / 0 | 900 / 100 |
| Buy 20 LAND | 80 / 20 | 920 / 80 |
| Advance five years | 80 / 20 | 920 / 80 |
| Sell 20 LAND | 180 / 0 | 820 / 100 |

## Explanation
The 100 mock USDC paid for the sale comes from the pool's own USDC reserves,
not from new minting, because the total supply was fixed at 1,000 when
liquidity was initialized. The pool took in 20 USDC when the LAND was bought
and paid out 100 when it was sold, so its USDC reserve fell from 920 to 820,
while its LAND went from 80 back to 100.