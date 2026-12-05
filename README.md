# Assignment 3

- Name: Soyeon Park
- NetID: sp9650

## Contract Addresses

- MockUSDC: `0x068641fea295f94Ac6e778e0b83FaCD13c904168`
- LandToken: `0x22aE387A55343Fa787b5b9383eD2a61F89c1Ae91`
- LandPool: `0xaD8c8EB3f4F4bf86f6Fa425E71726b24c3661f8c`

## Transactions

- [Buy LAND](https://sepolia.etherscan.io/tx/0xdbc220ecbff69d7f60468e759be3256fde538f02476e5f03907dfbc33ab1a18a)
- [Advance 5 Years](https://sepolia.etherscan.io/tx/0xaaeb774539aa76c54e607207b04dc90afeb8e95ec54b568e85e2ac33a24f1ca2)
- [Sell LAND](https://sepolia.etherscan.io/tx/0x772c167841743c0bd680fe55b1a25b40222d77b202c5225fed42951312446dc5)

## Test Results

15 passing, 0 failed, 0 pending.

## Observed Balances

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---:|---:|---:|---:|
| Initialize | 0 | 0 | 1000 | 100 |
| Request | 100 | 0 | 900 | 100 |
| Buy | 80 | 20 | 920 | 80 |
| Advance | 80 | 20 | 920 | 80 |
| Sell | 180 | 0 | 820 | 100 |

## Explanation

The 100 mock USDC paid for the sale comes from the existing USDC reserves of the pool. The pool's USDC balance decreases from 920 to 820, while its LAND balance increases from 80 to 100.

## Demo Video

`Assignment3_sp9650.mp4`
