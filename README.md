# Assignment 3 - LAND Token Exchange

Name: Anoop Vasist Navile Anandkumar
NetID: avn2049
Branch: students/anoop

## Contract addresses (Sepolia)

- LandPool: 0x6b59649B1afC0a730a78B08aAAEC777F5eAfE41B
  https://sepolia.etherscan.io/address/0x6b59649B1afC0a730a78B08aAAEC777F5eAfE41B
- MockUSDC: 0xf4cD734b5f4939B67dfD6b61e21Ee6eE3b189340
  https://sepolia.etherscan.io/address/0xf4cD734b5f4939B67dfD6b61e21Ee6eE3b189340
- LandToken: 0x650CB8298A101E88C865969D489e9Bda776b2f3b
  https://sepolia.etherscan.io/address/0x650CB8298A101E88C865969D489e9Bda776b2f3b

Deployment transactions:

- LandPool deploy: https://sepolia.etherscan.io/tx/0xa9344230fb591fbc3b13fa14b77922feea7f3218a8ee7d8e0796be097389145c
- MockUSDC deploy: https://sepolia.etherscan.io/tx/0x22870bbb4f7529e0812f785f81bea3ec8f4383afe5a4f4ccaa7551315366b3da
- LandToken deploy: https://sepolia.etherscan.io/tx/0xee8bea610694ca0bf15dd68a558e039335e3996062808db526162ee0f4c582d5
- MockUSDC setPool: https://sepolia.etherscan.io/tx/0xfa61e172ec4da016eee7951f3bae30a623d712c75fc8c10fa8954524cc48727a
- LandToken setPool: https://sepolia.etherscan.io/tx/0xc8f5c84c0aedc6d6559ac8d6929118e72d0a7e6823f5e6d8f6df2ed05badb9a9

Wallet used (admin): 0xFf000fEf62316bD180D134B717EC5a61B00355c2

## Demo transactions

- Buy: https://sepolia.etherscan.io/tx/0x19229c29597dc9a6dfda6cd0d137eb3ccfcfe436eb39c0413210a7de4344c64a
- Year change: https://sepolia.etherscan.io/tx/0x1781fabbf24a0ee36933131ab0c82bcfb2e34f29f1709887ec7453277718590b
- Sell: https://sepolia.etherscan.io/tx/0x0e49634a6d4e6dec537e0a1c33c1ac0e9bee7f1308e98003f5f4a22fb7b17680

Other transactions from the demo:

- Initialize liquidity: https://sepolia.etherscan.io/tx/0xe9620061ea1c6cf187bb6a95a6d2b0f6cdd9b563311415f97efcdbca3f8bcc75
- Request 100 USDC: https://sepolia.etherscan.io/tx/0x862bc95ed2dc119a37430bcd5d1301005cb2b58ce2fba06106337750d512a732
- Approve USDC: https://sepolia.etherscan.io/tx/0xa0ee4319ad1e4fc99bf4977a884a314f03e4ccd4307b5a0810c0540a87111efe
- Approve LAND: https://sepolia.etherscan.io/tx/0x781e96451dfb3364ce296d642aef0353754bb77b498ba86fd8cc8f1e72aefd65

## Demo video

avn2049_assignment3_demo.mp4 (submitted along with the pull request link)

## Balances I saw in the demo

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND |
|---|---|---|---|---|
| Initialize pool | 0 | 0 | 1000 | 100 |
| Request 100 USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

## Explanation

The 100 mock USDC I got for selling comes out of the pool's own USDC, nothing new is minted. When I sold 20 LAND the pool gave me 100 of its 920 USDC and took the 20 LAND back, so the pool went from 920 to 820 USDC and from 80 back to 100 LAND.

## Test results

npm test - 15 passing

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

15 passing
```

## Note

I added a small "Pool balances" section to the frontend (index.html and main.js) so the pool's USDC and LAND show up on the page during the demo.
