# Assignment 3 - LAND Token Exchange

- Name: Nikhil Mahana
- NetID: nm5224
- Network: Ethereum Sepolia
- Submission: Demonstration screenshots are submitted on Brightspace. All transaction hashes are listed below.

## Contract addresses
- MockUSDC: [0xC70EE0df07396966296c3c5F76DE09acbE7d4756](https://sepolia.etherscan.io/address/0xC70EE0df07396966296c3c5F76DE09acbE7d4756)
- LandToken: [0x43DF5bbcC94E77615e1CaE12627cC0E36a3f926c](https://sepolia.etherscan.io/address/0x43DF5bbcC94E77615e1CaE12627cC0E36a3f926c)
- LandPool: [0x5fea7a23F17fB2C8a59d60eBa88A17d47D29Aae3](https://sepolia.etherscan.io/address/0x5fea7a23F17fB2C8a59d60eBa88A17d47D29Aae3)
- Admin/deployer: 0xb27c792d0C84C87f8b577366E787Bf87C5DB77d4
- Deployment wiring (`setPool`) transactions:
  - [0x14916d22821772dd5a6a91443fe37c9d13c2072a457493e65b0256800b42e68c](https://sepolia.etherscan.io/tx/0x14916d22821772dd5a6a91443fe37c9d13c2072a457493e65b0256800b42e68c)
  - [0x6024be902c2907bbecf5ca8ab726dc4410662c0c32e649b0361f0f7573a2d55d](https://sepolia.etherscan.io/tx/0x6024be902c2907bbecf5ca8ab726dc4410662c0c32e649b0361f0f7573a2d55d)

## Sepolia transactions
- [Add initial liquidity](https://sepolia.etherscan.io/tx/0xc2d7644ef5295113e5a2e4ec162287fd05a57dac3e9a71fc8334fa5a4b296e5b): `0xc2d7644ef5295113e5a2e4ec162287fd05a57dac3e9a71fc8334fa5a4b296e5b`
- [Request 100 mock USDC](https://sepolia.etherscan.io/tx/0x8c03c8ecd5a017e17651797f70e506753714bced7c289c4dcb961297f4363468): `0x8c03c8ecd5a017e17651797f70e506753714bced7c289c4dcb961297f4363468`
- [Approve mock USDC (buy)](https://sepolia.etherscan.io/tx/0xf451b9be3393406e96d995478f72730eb5a88815a5a60a1cbb55864dc9bba503): `0xf451b9be3393406e96d995478f72730eb5a88815a5a60a1cbb55864dc9bba503`
- [Buy 20 LAND](https://sepolia.etherscan.io/tx/0x7358f9b18ee61b40eba770e69e8728084e170099fabdd753f0a0479ba90fc30f): `0x7358f9b18ee61b40eba770e69e8728084e170099fabdd753f0a0479ba90fc30f`
- [Advance 5 years](https://sepolia.etherscan.io/tx/0xb94b8ba5c513d812775bfcacd7e2170b077105879d3e7cbae8685a2d81dc6f22): `0xb94b8ba5c513d812775bfcacd7e2170b077105879d3e7cbae8685a2d81dc6f22`
- [Approve LAND (sell)](https://sepolia.etherscan.io/tx/0xe55c92f02dd5e7944c2a4e51748e51095745cfb5a2f3ff09e6569593a09f6be8): `0xe55c92f02dd5e7944c2a4e51748e51095745cfb5a2f3ff09e6569593a09f6be8`
- [Sell 20 LAND](https://sepolia.etherscan.io/tx/0x4346297655760e70d52573473f005d9f36d4b04e5cd5a58b6bd103edc5456f12): `0x4346297655760e70d52573473f005d9f36d4b04e5cd5a58b6bd103edc5456f12`

## Observed balances
Mock USDC / LAND. Final wallet balances (180 / 0), the Year 5 price of 5.0 and the Year 0 historical view were confirmed in the app.

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---|---|---|---|
| Initialize pool | 0 | 0 | 1,000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

## Test results
`npm run compile` (solc 0.8.28) then `npm test`:

```
Running node:test tests

  LandPool simulation
    ✔ starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity (358ms)
    ✔ validates constructor addresses; only admin can bind each token to a nonzero pool contract, once
    ✔ only the configured pool can mint each fixed supply once; arbitrary callers cannot mint
    ✔ only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty
    ✔ if either initial mint fails, both supplies and liquidityInitialized roll back (126ms)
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

## Where the 100 USDC for the sale comes from
The 100 mock USDC paid for the sale comes from the pool's own USDC reserve, which held 920 after the buy (900 left after the request plus the 20 paid by the buyer). Selling 20 LAND at 5 USDC each pays out 100, so the pool's USDC falls from 920 to 820 while its LAND rises from 80 back to 100. The pool absorbs an 80 USDC net loss because the price rose from 1 to 5 without any tokens moving.
