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


## Submission details

This demonstration uses the fresh Sepolia deployment below. The MP4 is submitted separately in Brightspace.

- Name: Qiaoyu Cao
- Test command and observed result: `15 passing (15 nodejs)`
- Demo video filename or course-staff-accessible link: `Assignment-3-Demo-Qiaoyu-Cao.mp4`

| Contract | Public Sepolia address | Deployment transaction link |
| --- | --- | --- |
| MockUSDC | `0x5149665E27acF2a849FC92C50386c9e2cdEb2875` | [Deployment transaction](https://sepolia.etherscan.io/tx/0x37775459d494d1b963c5427e613f1c7ce001e3cf43ceaeffb17cda6eb82d82f8) |
| LandToken | `0x0981fC056121fBE5859ca2F6903690ac1B0f31BE` | [Deployment transaction](https://sepolia.etherscan.io/tx/0xa726ebd5569c7d0a93bcfa707dd3e93465349753eddd5e3ee4a3ac7c849493a4) |
| LandPool | `0x41a03C34d1347f6B760f260d137E963368dbE59c` | [Deployment transaction](https://sepolia.etherscan.io/tx/0xa2f074f49c357f16b86829f2143585582fe36f556a7132b64420946a28e28504) |

| Action | Sepolia Etherscan link |
| --- | --- |
| Initialize liquidity | [Confirmed transaction](https://sepolia.etherscan.io/tx/0xda90c53b5e452ee55b209e7787fb24f3ebfc92602c16bb66d46740b6248145f1) |
| Request 100 mock USDC | [Confirmed transaction](https://sepolia.etherscan.io/tx/0xc18610eca8010ae4af5280c8564a8c88aa3fade57c929eed9044f66845179dc5) |
| USDC spending approval | [Confirmed transaction](https://sepolia.etherscan.io/tx/0x4e96c12e7790e52e42a9a393f7ecc6c987110128f7b12a63b36c20d19e50526a) |
| Buy 20 LAND | [Confirmed transaction](https://sepolia.etherscan.io/tx/0xdde39ac4891cf07d4c2d43e0c46234ff00cb8b879a070f7219720503a0b72be1) |
| Advance to Year 5 | [Confirmed transaction](https://sepolia.etherscan.io/tx/0x5397186d2d9edbcaa29c377f293b35d51435588f4e4c551bc831739eb7507475) |
| LAND spending approval | [Confirmed transaction](https://sepolia.etherscan.io/tx/0xc8a52f734ac91ee5bf80bd69de00faf7551a3925dcd2a25c3aba47d1244a8739) |
| Sell 20 LAND | [Confirmed transaction](https://sepolia.etherscan.io/tx/0x69eae194f38a3eecb8e908be73444c16851f433e2137b1715abbc3537851f5de) |

### Observed balances

| Stage | Wallet mock USDC | Wallet LAND | Pool mock USDC | Pool LAND |
| --- | ---: | ---: | ---: | ---: |
| Initialize liquidity | 0 | 0 | 1000 | 100 |
| Request 100 mock USDC | 100 | 0 | 900 | 100 |
| Buy 20 LAND | 80 | 20 | 920 | 80 |
| Advance five years | 80 | 20 | 920 | 80 |
| Sell 20 LAND | 180 | 0 | 820 | 100 |

The sale pays 100 mock USDC from the pool's existing reserves, not from a new mint. For the required sequence, the pool receives 20 LAND back and its mock USDC falls from 920 to 820; the year change itself moves no tokens.
