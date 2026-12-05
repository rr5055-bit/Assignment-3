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

---

## Submission

- **Name:** Vritika Srivastava
- **NetID:** vs3518
- **Demo video:** [Google Drive recording](https://drive.google.com/file/d/1hylSciDOnin9vsY5GNA7vsNWXtHcoP8o/view?usp=sharing) (file: `Vritika_Srivastava_vs3518_Assignment3.mov`, 5 min 21 s, one continuous take; shared as "Anyone with the link")

### Frontend customization

The provided app only showed wallet balances, so I added a **Pool** panel (`frontend/index.html`, `frontend/src/main.js`, `frontend/src/style.css`) that reads the pool's mock USDC and LAND balances on every refresh, and a status message under the trade and timeline buttons that says which MetaMask request to confirm next. No trading logic was changed.

### Deployed contracts (Sepolia)

| Contract | Address |
| --- | --- |
| MockUSDC | [`0xfE68B13aD8d18d82d99ec6AC0dB9ee4eBC885835`](https://sepolia.etherscan.io/address/0xfE68B13aD8d18d82d99ec6AC0dB9ee4eBC885835) |
| LandToken | [`0xa68c5772C79916d9A4810C022c804a9Bf2E64242`](https://sepolia.etherscan.io/address/0xa68c5772C79916d9A4810C022c804a9Bf2E64242) |
| LandPool | [`0xDc674d37Eae06D7ce4D978B20aEc8f31b55F1407`](https://sepolia.etherscan.io/address/0xDc674d37Eae06D7ce4D978B20aEc8f31b55F1407) |

### Transactions (Sepolia Etherscan)

| Step | Etherscan link |
| --- | --- |
| Initialize liquidity | [0x866f4c80…e95509](https://sepolia.etherscan.io/tx/0x866f4c8028f8a14fcd8da174eb252fc686847be394d76f71fc87524839e95509) |
| Request 100 mock USDC | [0xb28c9486…927946](https://sepolia.etherscan.io/tx/0xb28c9486cd4a1ed9a912c63d5c8d6a6c7f238cfd69ca840c2bd343d771927946) |
| Approve mock USDC (buy) | [0x8d4c025b…87ab60](https://sepolia.etherscan.io/tx/0x8d4c025ba5395afdfe0aad7d665d3ca20d2b8fb793c7066a448a9d3a8d87ab60) |
| **Buy 20 LAND** | [0x2e965ff7…8bb6c2](https://sepolia.etherscan.io/tx/0x2e965ff79f632939980c6575eb0d5326c7e7b12e9672432cf1a2b4f0a18bb6c2) |
| **Advance 5 years (year change)** | [0x9985a9df…a861e9](https://sepolia.etherscan.io/tx/0x9985a9dfc2d653be6afab51e97b6704efa545ae69b685b39ce89e899e2a861e9) |
| Approve LAND (sell) | [0xab0635ae…733b5f](https://sepolia.etherscan.io/tx/0xab0635aed99421259c33cc90f8a409226a6bc65126531b2ac07dca0915733b5f) |
| **Sell 20 LAND** | [0x777fd302…16d668](https://sepolia.etherscan.io/tx/0x777fd3022b2076982c1e99c0bc5409d9e6967f8815a97dc701f463584816d668) |

### Test results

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

### Observed balances (mock USDC / LAND)

Balances shown in the app during the recorded demo (they match the expected values and the final on-chain state):

| Stage | Wallet USDC | Wallet LAND | Pool USDC | Pool LAND | Shown in video at |
| --- | ---: | ---: | ---: | ---: | :---: |
| Initialize pool | 0 | 0 | 1,000 | 100 | 0:43 |
| Request 100 USDC | 100 | 0 | 900 | 100 | 1:05 |
| Buy 20 LAND | 80 | 20 | 920 | 80 | 2:10 |
| Advance five years | 80 | 20 | 920 | 80 | 2:54 |
| Sell 20 LAND | 180 | 0 | 820 | 100 | 3:59 |
| After Return to Year 0 → View current year | 180 | 0 | 820 | 100 | 4:27 (on-chain year still 5) |

### Where the 100 mock USDC for the sale comes from

No new mock USDC is minted for the sale: the 100 mock USDC is paid out of the pool's existing reserve, which holds the remaining initial liquidity plus the 20 mock USDC received from the Year 0 purchase. When the 20 LAND are sold at 5 mock USDC each, the pool's USDC reserve falls from 920 to 820 while its LAND reserve rises from 80 back to 100. The wallet's 80 mock USDC profit (paid 20, received 100) is therefore funded entirely by the pool's reserves, so the total supplies stay at 1,000 mock USDC and 100 LAND.
