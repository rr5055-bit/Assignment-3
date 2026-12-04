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

## Submission

- **Name:** Ka Pui Cheung
- **NetID:** kc5931
- **Branch:** `students/ka-pui-cheung`
- **Demo video:** `assignment-3-demo.mp4` (submitted with the PR URL, 4 min 4 s, one continuous take)

### Public contract addresses (Sepolia)

These contracts were deployed fresh for the demonstration, and every transaction in the video and below uses them.

The contracts were deployed through the public Sepolia RPC `https://ethereum-sepolia-rpc.publicnode.com` instead of an Alchemy endpoint.

| Contract | Address | Deployment transaction |
| --- | --- | --- |
| MockUSDC | [`0x5C342c0D9365C0F57E389475A3430CD1cC05fe35`](https://sepolia.etherscan.io/address/0x5C342c0D9365C0F57E389475A3430CD1cC05fe35) | [`0x60e258ef7ccdbd6384e1f9e51f83bcae31afbdb6e50262bcb9b938cc228385a2`](https://sepolia.etherscan.io/tx/0x60e258ef7ccdbd6384e1f9e51f83bcae31afbdb6e50262bcb9b938cc228385a2) |
| LandToken | [`0x11Bd5C24fcBFFfe475CFe4f4c1fB905ea61C2B60`](https://sepolia.etherscan.io/address/0x11Bd5C24fcBFFfe475CFe4f4c1fB905ea61C2B60) | [`0xf6c9483f3c17bc906386184d46e5018e8672f3149f217b3766474c41db6b05ad`](https://sepolia.etherscan.io/tx/0xf6c9483f3c17bc906386184d46e5018e8672f3149f217b3766474c41db6b05ad) |
| LandPool | [`0x8f32C3476384E45eFEc4b7E05a5413c3dd855Ec4`](https://sepolia.etherscan.io/address/0x8f32C3476384E45eFEc4b7E05a5413c3dd855Ec4) | [`0x1d8faf53bb93af0e0f75c64b8c4c6b721c03d1eafae0d9492d26a9bdc31d4c0c`](https://sepolia.etherscan.io/tx/0x1d8faf53bb93af0e0f75c64b8c4c6b721c03d1eafae0d9492d26a9bdc31d4c0c) |

### Sepolia Etherscan links

All transactions are from the admin wallet `0xd5b7de79B53b80C054eA450F441d43D58006C25D`.

- [Add initial liquidity](https://sepolia.etherscan.io/tx/0x5d60bda3140b4a9cfa19f764160bb30c0ad54750f113d7d2b6747e57fcb96437)
- [Request 100 mock USDC](https://sepolia.etherscan.io/tx/0xcba87b2fd76041991a620a9d03f8ce56a9b6c8447733ca4edfe4aa17a2a6657b)
- [USDC spending approval](https://sepolia.etherscan.io/tx/0x7684ee9b316aed7483a57c0ab973aab098dc48298337c9d98d29383f938e7210)
- [Buy 20 LAND](https://sepolia.etherscan.io/tx/0x02b81741a4ee0c1175b93ab2dbf2956fc3e68efe971795711ba54c70513a21c5)
- [Year change: advance 5 years](https://sepolia.etherscan.io/tx/0x3d92c4e575d59e446e1d1780b2460505b17c45e180e4d1e3d676eba7a3f7eb8d)
- [LAND spending approval](https://sepolia.etherscan.io/tx/0xadef25546266b86733c454d090dd870b70b719ede9e15a2376dafc9d71118100)
- [Sell 20 LAND](https://sepolia.etherscan.io/tx/0xcde54daeffd86da59d3db1f611376b0a3dc0f22e8bddc9febc38c1a08b46ed58)

### What I implemented

- `MockUSDC` (6 decimals) and `LandToken` (0 decimals) start with zero supply. The admin binds each token to the pool once with `setPool`, and only that pool can call `mintInitialSupply` once (1,000 mock USDC and 100 LAND).
- `LandPool.initializeLiquidity` is admin only and runs once. It calls `mintInitialSupply` on both tokens, so if either mint fails the whole transaction (including `liquidityInitialized`) reverts.
- `requestUsdc` moves mock USDC from the pool's reserves to the admin wallet and never mints. `buy` is only allowed in Year 0 at 1 mock USDC per LAND, and `sell` only in Year 5 at 5 mock USDC per LAND when the pool has enough mock USDC. `advanceFiveYears` is admin only, runs once, and only changes `currentYear`.
- Prices are stored in mock USDC base units per whole LAND (`1 * 10**6` and `5 * 10**6`). LAND has 0 decimals, so `landAmount * pricePerLand()` is already in USDC base units and needs no scaling.
- Trades use `SafeERC20`, so a missing balance or allowance reverts inside the token and the whole swap is undone.

### Test results

`npm run compile` and `npm test` (Node 26.13.1, Hardhat 3.21.2):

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

No pending tests.

### Balances observed in the demonstration

Observed values are read from the dapp in the video. Expected values are from the assignment table.

| Stage | Expected wallet (USDC / LAND) | Observed wallet | Expected pool (USDC / LAND) | Observed pool |
| --- | --- | --- | --- | --- |
| Initialize pool | 0 / 0 | 0 / 0 | 1,000 / 100 | 1,000 / 100 |
| Request 100 USDC | 100 / 0 | 100 / 0 | 900 / 100 | 900 / 100 |
| Buy 20 LAND | 80 / 20 | 80 / 20 | 920 / 80 | 920 / 80 |
| Advance five years | 80 / 20 | 80 / 20 | 920 / 80 | 920 / 80 |
| Sell 20 LAND | 180 / 0 | 180 / 0 | 820 / 100 | 820 / 100 |

### Where the 100 mock USDC for the sale comes from

The 100 mock USDC paid for the sale comes directly from the pool's existing mock USDC balance, and no new mock USDC is minted for the sale. The pool started with 1,000 mock USDC and 100 LAND minted once during initialization, went to 900 mock USDC and 100 LAND after I requested 100 mock USDC, and stood at 920 mock USDC and 80 LAND after I bought 20 LAND for 20 mock USDC in Year 0 and advanced five years. When I sell those 20 LAND back in Year 5 at 5 mock USDC each, the pool takes my 20 LAND and transfers 100 mock USDC to my wallet, changing the pool's reserves from 920 mock USDC and 80 LAND to 820 mock USDC and 100 LAND while my wallet goes from 80 mock USDC and 20 LAND to 180 mock USDC and 0 LAND.
