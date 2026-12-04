# Assignment 3 - LAND Token Exchange

Student: Buddhsen Tripathi (NetID: bt2609)

A Solidity token exchange on Ethereum Sepolia, initialized once with 1,000 mock USDC (6 decimals) and 100 indivisible LAND tokens (0 decimals).
Users buy LAND for 1 USDC per token in Year 0 and sell it back for 5 USDC in Year 5, after the admin advances the simulation.

## Deployed contracts

All links below use Sepolia Etherscan.

| Contract | Public address | Deployment transaction hash |
|---|---|---|
| MockUSDC | [0xFb579305D3b1c2e636e461D24A2416Bc0b98Ad32](https://sepolia.etherscan.io/address/0xFb579305D3b1c2e636e461D24A2416Bc0b98Ad32) | [0x7bfe9746c4010074ad59a6e682ec77cd9597c6fc72e94383b16b7e45eb3b9923](https://sepolia.etherscan.io/tx/0x7bfe9746c4010074ad59a6e682ec77cd9597c6fc72e94383b16b7e45eb3b9923) |
| LandToken | [0x3179A15172e68c8cd27710320d4878E0B573a30f](https://sepolia.etherscan.io/address/0x3179A15172e68c8cd27710320d4878E0B573a30f) | [0xa76b57dae3da0db110c70a6793dfd3b0a5df05ff849f42083cb8853339390e02](https://sepolia.etherscan.io/tx/0xa76b57dae3da0db110c70a6793dfd3b0a5df05ff849f42083cb8853339390e02) |
| LandPool | [0xAF8aDD1C84055aB8A5612ECCA641475db5C97AF3](https://sepolia.etherscan.io/address/0xAF8aDD1C84055aB8A5612ECCA641475db5C97AF3) | [0xf5facb09368d09765757eb901056c5b41ec9f296d147cf1945e58a6ade87c71a](https://sepolia.etherscan.io/tx/0xf5facb09368d09765757eb901056c5b41ec9f296d147cf1945e58a6ade87c71a) |

## Demonstration

Recording: The recording is submitted separately through Brightspace.

Wallet: [0xC31581ee849E763bf5Fc916864C2c77838cb8550](https://sepolia.etherscan.io/address/0xC31581ee849E763bf5Fc916864C2c77838cb8550).

These actual balances were verified using historical Sepolia RPC calls at the block containing each linked transaction. Amounts are shown in tokens, not base units.

| Stage and transaction | Block | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---:|---:|---:|---:|---:|
| [Initialize liquidity](https://sepolia.etherscan.io/tx/0xd8fdc6e82eeb1e41651ec8ef0129ce22fa282a15af716071256ef2e459bb56b5) | 12269791 | 0 | 0 | 1000 | 100 |
| [Request 100 USDC](https://sepolia.etherscan.io/tx/0xfdd08585d93919021e4388bbf3739c7820a94d7f12b150dea5fb4339f0c68039) | 12269795 | 100 | 0 | 900 | 100 |
| [Buy 20 LAND at Year 0](https://sepolia.etherscan.io/tx/0x2aff1ce507436ba875adf23c2d4ac121fcce337bed22f178b9950edd005935e9) | 12269798 | 80 | 20 | 920 | 80 |
| [Advance from Year 0 to Year 5](https://sepolia.etherscan.io/tx/0x7b31a4d39c85fe8dd545e94bcde4478ab27e4616e31bc4f4418eebef02603cdc) | 12269800 | 80 | 20 | 920 | 80 |
| [Sell 20 LAND at Year 5](https://sepolia.etherscan.io/tx/0x9dfa7aa5d8c4b6d0a8fd43b4c7b549843b870d3b65d26cdc2a491ce72f211b3d) | 12269806 | 180 | 0 | 820 | 100 |

The 100 mock USDC received during the sale comes from the pool's existing reserves. The pool receives 20 USDC during the purchase and pays out 100 USDC during the sale, reducing its reserves by a net 80 USDC across the two trades. No additional tokens are minted during trading.

## Compilation and tests

- `npm run compile`: passed with Solidity 0.8.28.
- `npm test`: 15 tests passed, 0 failed, none pending.
