# Assignment 3 — LAND Trading Simulation

**Name:** Ishan Tandon  
**NetID:** it2453  
**Network:** Ethereum Sepolia (chain ID 11155111)

## Implementation

The three Solidity contracts implement one-time minting of 1,000 mock USDC (6 decimals) and 100 LAND (0 decimals), liquidity initialization, reserve-based USDC requests, buying LAND at Year 0 and selling LAND at Year 5. The admin can advance the simulation once, changing the price from 1 to 5 mock USDC per LAND without transferring tokens. The frontend was updated to display both wallet and pool balances.

## Deployment

Deployment wallet: `0x69238640151c688ec9A1fcFe5459d892b319d62C`

| Contract | Address |
|---|---|
| MockUSDC | [0x50eCD36Bf9C7F5d79faA662B02f4A77dD7E71D44](https://sepolia.etherscan.io/address/0x50eCD36Bf9C7F5d79faA662B02f4A77dD7E71D44) |
| LandToken | [0x314F3EC863633a8154B35932E029f4282523CA3B](https://sepolia.etherscan.io/address/0x314F3EC863633a8154B35932E029f4282523CA3B) |
| LandPool | [0xB0A7221D36D165d1643f365f1EaeDb8911634e72](https://sepolia.etherscan.io/address/0xB0A7221D36D165d1643f365f1EaeDb8911634e72) |

Deployment script confirmation transactions: [Confirmation 1](https://sepolia.etherscan.io/tx/0x2cf35e51d6455bd047372f3f8b6639bd3a12607003d32012ec209c5f6c77e807), [Confirmation 2](https://sepolia.etherscan.io/tx/0x9817fbc2c328e8e6d83518ef772d986526188348378b0e7392d9ff3e2a58b885). The script also verified a fresh simulation.

Contract creation transaction hashes: see the Contract Creator transaction on each linked contract page.

## Demonstration transactions

| Action | Sepolia Etherscan transaction |
|---|---|
| Add initial liquidity | [Transaction](https://sepolia.etherscan.io/tx/0x168f8a9ffe54557e3cc3095246607ff09835220e9be51dbdec0fd668f5751bbb) |
| Request 100 mock USDC | [Transaction](https://sepolia.etherscan.io/tx/0x62e5ed3f4d536da2908e5d128e0540531962d671c2c8322edc7c922fb11c023d) |
| Approve mock USDC | [Transaction](https://sepolia.etherscan.io/tx/0x5b69d70e6dadc58ba8b87bedcd7006e9cfcb81585ca5399b3f6c104bdde9f4a4) |
| Buy 20 LAND | [Transaction](https://sepolia.etherscan.io/tx/0xb63964a6e2d17d722452a8af24a6b94dbe994f107db2388a9a04ece8fbc11d55) |
| Advance five years | [Transaction](https://sepolia.etherscan.io/tx/0xc29ddc3d45f3bc8687e7b58139b7be28ebc4fa65b348e72cadf27ccd5a36657e) |
| Approve LAND | [Transaction](https://sepolia.etherscan.io/tx/0xee4b2fccba503f0301ea90e362afc97472af470d147b913e6b2900667a13d90a) |
| Sell 20 LAND | [Transaction](https://sepolia.etherscan.io/tx/0x1674a78074d299a70610f79f270b344f72f2e1d707ec27a7fdcb93772dac7b91) |

## Demonstration balances

The following balance progression is calculated from the demonstrated transaction sequence. The final balances were observed in the application and matched the expected values.

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---:|---:|---:|---:|
| Initialize liquidity | 0 | 0 | 1,000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

The final on-chain year and viewing year were both 5, and the displayed price was 5 mock USDC per LAND.

## Explanation

The 100 mock USDC paid for the sale comes from the existing liquidity pool reserves, not from newly minted tokens. When 20 LAND is returned to the pool, its USDC reserves decrease from 920 to 820 while its LAND reserves increase from 80 to 100.

## Test results

All 15 required automated tests passed using `npm test`, with zero failures and zero pending tests. The tests cover token supplies, permissions, liquidity initialization and rollback, fractional USDC requests, balance and allowance checks, trading restrictions, year advancement and final balances.

```text
15 passing (15 nodejs)
```

## Run locally

Use the Node.js version specified in `.nvmrc`, install the dependencies with `npm i`, and copy `.env.example` to `.env`. Configure the Sepolia RPC URL and a dedicated test wallet private key locally; do not commit credentials.

```bash
npm run compile
npm test
npm run deploy:sepolia
```

Set `VITE_POOL_ADDRESS` in `.env` to the deployed pool address and start the frontend:

```bash
npm run dev
```

Connect the deployment wallet in MetaMask on Ethereum Sepolia.

## Demo video

`Assignment-3-Demo.mp4` (submitted separately).


## Contract Creation Transactions

- [MockUSDC Deployment](https://sepolia.etherscan.io/tx/0xf3d540725ce7f26bb5c4fad4603e5e96e7ba64393f65eeb04d389064cd866963)
- [LandToken Deployment](https://sepolia.etherscan.io/tx/0x7986a8bb1601f6b3d93f3066492ee2d49edcae1f69d3c0b1dd67b1cc1d1ba454)
- [LandPool Deployment](https://sepolia.etherscan.io/tx/0x4317f4bddfb82f239c92682eefb05ff955af3d2f7ab3d3724bb826b61226c200)

