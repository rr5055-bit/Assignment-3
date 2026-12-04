# Assignment 3 - LAND Token Exchange

**Name:** RenYu Wu

**NetID:** rw4057

**Branch:** students/RenYu_Wu

## Implementation

I completed MockUSDC, LandToken, and LandPool using the provided interfaces. The admin can bind each token to the pool once, and only that pool can mint the fixed supply. USDC uses six decimals and LAND uses zero, so all prices and payments are calculated with integer base units.

The pool starts at Year 0. Buying transfers USDC into the pool and LAND to the buyer in the same transaction. The admin can advance to Year 5 once, which changes the price without moving any tokens. Selling then transfers LAND back and pays USDC from the pool. Failed operations revert, including a failure during either initial mint.

I also added pool reserve balances to the supplied frontend so the recording can show both sides of each trade. The deployment script saves the public deployment transaction hashes along with the contract addresses.

## Test results

With Node 26.7.0, `npm run compile` succeeded and `npm test` reported **15 passing tests, with no pending tests**, on December 3, 2026. The tests check permissions, one-time minting, initialization rollback, exact USDC base units, reserves, approvals, balances, and the complete trading sequence. See [test results](submission/Test-results.txt) and the [full test output](submission/Test-output.txt), captured again on December 4, 2026 (15 passing, no pending tests).

## Where the sale payment comes from

The 100 mock USDC paid for the sale comes from the pool's existing reserves, not from new minting. After the request, the pool has 900 USDC; buying 20 LAND adds 20 USDC, and selling those tokens later removes 100 USDC, leaving 820 USDC and 100 LAND. Advancing the year changes the price but does not add money to the pool.

## Sepolia deployment and demonstration

The deployment records below are complete. Trading links, observed demonstration balances, and the video will be added after the recording. Local tests and Sepolia deployment are complete. Liquidity is still uninitialized; the required continuous demonstration video remains to be recorded.

- MockUSDC address: `0xa349a35c36ACb5F228159CfF1235a049b84fBE7C`
- LAND address: `0x76CAE3f0AB63D024E4634d650510a2AFe68ED2b0`
- LandPool address: `0xE6ea4A963Af113ab65057f38b2550Ea4Aaf3F9cA`
- Deployment transactions:
  - usdc: https://sepolia.etherscan.io/tx/0x51110374eeb12e97da524198cc5c046a5d1dc0b869fcd1a6743777ffb4bdc999
  - land: https://sepolia.etherscan.io/tx/0x2eda2e7d4614ed61e75528ca6d85683cef6b2df8ac7c5d99ea43951de2fbabdd
  - pool: https://sepolia.etherscan.io/tx/0xc61ab1df7683c593d5b01c599ccba1aa2c661d4f71143a5b1057148b373c0183
- USDC approval Etherscan link: pending recording
- Buy Etherscan link: pending recording
- Year change Etherscan link: pending recording
- LAND approval Etherscan link: pending recording
- Sell Etherscan link: pending recording
- Video filename or accessible link: pending recording

| Stage | Observed wallet USDC | Observed wallet LAND | Observed pool USDC | Observed pool LAND |
| --- | --- | --- | --- | --- |
| Initialize pool | Pending | Pending | Pending | Pending |
| Request 100 USDC | Pending | Pending | Pending | Pending |
| Buy 20 LAND | Pending | Pending | Pending | Pending |
| Advance five years | Pending | Pending | Pending | Pending |
| Sell 20 LAND | Pending | Pending | Pending | Pending |

See [recording checklist](submission/Recording-checklist.md) for the required sequence and expected balances.

## Verified pre-demo state

At Sepolia block 12,272,216, the pool was at Year 0 with liquidity not yet initialized. Both the admin wallet and pool held zero mock USDC and zero LAND. This is the fresh state before the required demonstration, not the final trading result. See [on-chain state](submission/Pre-demo-state.json).

## Run locally

```sh
nvm use
npm ci
npm run compile
npm test
```

For Sepolia, configure the Alchemy Ethereum Sepolia HTTPS URL and dedicated test-wallet key in the ignored `.env` file. Do not commit that file or show it in a recording.

```sh
npm run deploy:sepolia
# Set VITE_POOL_ADDRESS in .env to the printed pool address.
npm run dev
```

Connect the same wallet in MetaMask on Sepolia. Start the recording before initializing liquidity. The historical Year 0 view does not reset the on-chain state.

## Course repository

Original scaffold: https://github.com/rr5055-bit/Assignment-3
