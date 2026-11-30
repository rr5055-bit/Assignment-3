# Assignment 3 - LAND Token Exchange

Student: Yang Han (yh4202)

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

## Local checks

- `npm run compile`: passed
- `npm test`: 15 passing
- `npm run build`: passed

## Sepolia deployment

- Admin wallet: `0xA40Fb52f591841e30547a11aF6927746ee57D9c0`
- Mock USDC: `0x28e20f4a9B70779BD209dB8389af7c5A7556AC69`
- LAND: `0x9446acbf85fca1C4229E4d7b6f727a60Db154A78`
- LandPool: `0xaE72018c37A51f3bF7304D630BeF2e2034Cc9857`

In the local test, the wallet finishes with 180 mock USDC and 0 LAND; the pool finishes with 820 mock USDC and 100 LAND. The 100 mock USDC paid on the sale comes from the pool's existing reserves. Selling returns 20 LAND to the pool and reduces its USDC reserve from 920 to 820.
