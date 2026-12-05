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

All seven demonstration transactions succeeded on Sepolia. The balances below were verified from the chain at each transaction’s block. See [transaction and balance records](submission/Demo-transactions.json). Demonstration video: `blockchain_assignment3.mp4`, to be attached separately to the Brightspace submission.

- MockUSDC address: `0xa349a35c36ACb5F228159CfF1235a049b84fBE7C`
- LAND address: `0x76CAE3f0AB63D024E4634d650510a2AFe68ED2b0`
- LandPool address: `0xE6ea4A963Af113ab65057f38b2550Ea4Aaf3F9cA`
- Deployment transactions:
  - usdc: https://sepolia.etherscan.io/tx/0x51110374eeb12e97da524198cc5c046a5d1dc0b869fcd1a6743777ffb4bdc999
  - land: https://sepolia.etherscan.io/tx/0x2eda2e7d4614ed61e75528ca6d85683cef6b2df8ac7c5d99ea43951de2fbabdd
  - pool: https://sepolia.etherscan.io/tx/0xc61ab1df7683c593d5b01c599ccba1aa2c661d4f71143a5b1057148b373c0183
- Initialize pool: https://sepolia.etherscan.io/tx/0x8538a3e201f79ccb00440c917574f72280ad3a4469a9fa90d9f87db16844c640
- Request 100 USDC: https://sepolia.etherscan.io/tx/0xd508ca227fa4d1bcee30cc600082f7f92e0add6c01fd776c943609dd07be9186
- Approve USDC: https://sepolia.etherscan.io/tx/0xf9ecdd5fdd476160fd68eed31a2e6d2b63b92e8a6f8d337d95c50e8470dea81d
- Buy 20 LAND: https://sepolia.etherscan.io/tx/0x117e667be9c66af14d7c374d70618a5a6070ef105d2251d337f24c488329dff1
- Advance five years: https://sepolia.etherscan.io/tx/0x0bea3ea1aef511c4de84981960143d811d04c42e587355dafd75fe4bb6aad753
- Approve LAND: https://sepolia.etherscan.io/tx/0x691c59809a5c77a6edf476fa151a9998b0be8acbb63c499ca98ad71b5299bdb5
- Sell 20 LAND: https://sepolia.etherscan.io/tx/0x3a242d501a3dcbcf453d2ea9c68db9eb6fe4382b2a089af36f66ec4857036f24
- Video filename: `blockchain_assignment3.mp4` (separate Brightspace attachment).

| Stage | Observed wallet USDC | Observed wallet LAND | Observed pool USDC | Observed pool LAND |
| --- | --- | --- | --- | --- |
| Initialize pool | 0.0 | 0 | 1000.0 | 100 |
| Request 100 USDC | 100.0 | 0 | 900.0 | 100 |
| Buy 20 LAND | 80.0 | 20 | 920.0 | 80 |
| Advance five years | 80.0 | 20 | 920.0 | 80 |
| Sell 20 LAND | 180.0 | 0 | 820.0 | 100 |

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
