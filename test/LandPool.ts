import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";

// Reusable fresh deployment. Only call after implementing token/funding TODOs.
export async function deployEmptyFixture() {
  const connection = await network.connect();
  const { ethers } = connection;
  const [admin, other] = await ethers.getSigners();
  const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
  const land = await ethers.deployContract("LandToken", [admin.address]);
  await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);
  const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
  await pool.waitForDeployment();
  const poolAddress = await pool.getAddress();
  await (await usdc.setPool(poolAddress)).wait();
  await (await land.setPool(poolAddress)).wait();
  // Close connection in your test's finally block: await connection.close().
  return { connection, ethers, admin, other, usdc, land, pool, poolAddress };
}

// Use the empty fixture for initialization/permission tests, this one for trades.
export async function deployFundedFixture() {
  const fixture = await deployEmptyFixture();
  try {
    await (await fixture.pool.initializeLiquidity()).wait();
    await (await fixture.pool.requestUsdc(100_000_000n)).wait();
    return fixture;
  } catch (error) {
    await fixture.connection.close();
    throw error;
  }
}

const USDC = 1_000_000n; // 1 mock USDC in base units (6 decimals)
const ZERO = "0x0000000000000000000000000000000000000000";

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

// Runs a test body against a fixture and always closes the connection.
async function withFixture(make: () => Promise<Fixture>, body: (f: Fixture) => Promise<void>) {
  const f = await make();
  try {
    await body(f);
  } finally {
    await f.connection.close();
  }
}

// Asserts a call reverts and that the revert reason contains `reason`.
async function expectRevert(promise: Promise<unknown>, reason: string) {
  await assert.rejects(promise, (error: any) => {
    const text = [error?.reason, error?.shortMessage, error?.message].filter(Boolean).join(" ");
    assert.ok(text.includes(reason), `expected revert "${reason}", got: ${text}`);
    return true;
  });
}

// [walletUSDC, walletLAND, poolUSDC, poolLAND]
async function balances(f: Fixture, wallet: string) {
  return [
    await f.usdc.balanceOf(wallet),
    await f.land.balanceOf(wallet),
    await f.usdc.balanceOf(f.poolAddress),
    await f.land.balanceOf(f.poolAddress),
  ];
}

async function send(txPromise: Promise<any>) {
  const tx = await txPromise;
  return tx.wait();
}

describe("LandPool assignment", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.deepEqual(await balances(f, f.admin.address), [0n, 0n, 0n, 0n]);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), 1n * USDC);
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
      assert.equal(await f.pool.admin(), f.admin.address);
      assert.equal(await f.pool.usdc(), await f.usdc.getAddress());
      assert.equal(await f.pool.land(), await f.land.getAddress());
      assert.equal(await f.usdc.pool(), f.poolAddress);
      assert.equal(await f.land.pool(), f.poolAddress);
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { ethers, admin, other } = f;
      const usdcAddr = await f.usdc.getAddress();
      const landAddr = await f.land.getAddress();
      await expectRevert(ethers.deployContract("MockUSDC", [ZERO]), "Admin is zero address");
      await expectRevert(ethers.deployContract("LandToken", [ZERO]), "Admin is zero address");
      await expectRevert(ethers.deployContract("LandPool", [ZERO, landAddr, admin.address]), "USDC is zero address");
      await expectRevert(ethers.deployContract("LandPool", [usdcAddr, ZERO, admin.address]), "LAND is zero address");
      await expectRevert(ethers.deployContract("LandPool", [usdcAddr, landAddr, ZERO]), "Admin is zero address");
      await expectRevert(ethers.deployContract("LandPool", [usdcAddr, usdcAddr, admin.address]), "Tokens must differ");

      // Fresh, unbound tokens to exercise setPool.
      const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
      const land = await ethers.deployContract("LandToken", [admin.address]);
      for (const token of [usdc, land]) {
        await expectRevert(token.connect(other).setPool(f.poolAddress), "Only admin");
        await expectRevert(token.setPool(ZERO), "Pool is zero address");
        await expectRevert(token.setPool(other.address), "Pool is not a contract");
        assert.equal(await token.pool(), ZERO);
        await send(token.setPool(f.poolAddress));
        assert.equal(await token.pool(), f.poolAddress);
        await expectRevert(token.setPool(f.poolAddress), "Pool already set");
      }
      // The fixture's tokens are already bound and cannot be rebound.
      await expectRevert(f.usdc.setPool(f.poolAddress), "Pool already set");
      await expectRevert(f.land.setPool(f.poolAddress), "Pool already set");
    });
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      for (const token of [f.usdc, f.land]) {
        await expectRevert(token.connect(f.admin).mintInitialSupply(), "Only pool");
        await expectRevert(token.connect(f.other).mintInitialSupply(), "Only pool");
      }
      // A token with no pool configured cannot mint at all.
      const unbound = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
      await expectRevert(unbound.mintInitialSupply(), "Pool not set");

      // Act as the pool contract itself to show each token mints only once.
      await f.connection.provider.request({ method: "hardhat_impersonateAccount", params: [f.poolAddress] });
      await f.connection.provider.request({ method: "hardhat_setBalance", params: [f.poolAddress, "0x56BC75E2D63100000"] });
      const poolSigner = await f.ethers.getSigner(f.poolAddress);
      await send(f.usdc.connect(poolSigner).mintInitialSupply());
      await send(f.land.connect(poolSigner).mintInitialSupply());
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 1_000n * USDC);
      assert.equal(await f.land.balanceOf(f.poolAddress), 100n);
      await expectRevert(f.usdc.connect(poolSigner).mintInitialSupply(), "Supply already minted");
      await expectRevert(f.land.connect(poolSigner).mintInitialSupply(), "Supply already minted");
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await expectRevert(f.pool.connect(f.other).initializeLiquidity(), "Only admin");
      assert.equal(await f.pool.liquidityInitialized(), false);
      await send(f.pool.initializeLiquidity());
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.deepEqual(await balances(f, f.admin.address), [0n, 0n, 1_000n * USDC, 100n]);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);
      await expectRevert(f.pool.initializeLiquidity(), "Liquidity already initialized");
      assert.deepEqual(await balances(f, f.admin.address), [0n, 0n, 1_000n * USDC, 100n]);
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { ethers, admin } = f;
      const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
      const land = await ethers.deployContract("LandToken", [admin.address]);
      const usdcAddr = await usdc.getAddress();
      const landAddr = await land.getAddress();
      const poolA = await ethers.deployContract("LandPool", [usdcAddr, landAddr, admin.address]);
      const poolB = await ethers.deployContract("LandPool", [usdcAddr, landAddr, admin.address]);
      // USDC trusts pool A, LAND trusts pool B, so each pool can mint only one token.
      await send(usdc.setPool(await poolA.getAddress()));
      await send(land.setPool(await poolB.getAddress()));

      // Pool A: USDC mint succeeds, then LAND mint fails -> USDC mint must roll back.
      await expectRevert(poolA.initializeLiquidity(), "Only pool");
      // Pool B: USDC mint fails first.
      await expectRevert(poolB.initializeLiquidity(), "Only pool");

      for (const p of [poolA, poolB]) {
        assert.equal(await p.liquidityInitialized(), false);
        assert.equal(await usdc.balanceOf(await p.getAddress()), 0n);
        assert.equal(await land.balanceOf(await p.getAddress()), 0n);
      }
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await usdc.supplyMinted(), false);
      assert.equal(await land.supplyMinted(), false);
    });
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await send(f.pool.initializeLiquidity());
      await send(f.pool.requestUsdc(100n * USDC));
      assert.deepEqual(await balances(f, f.admin.address), [100n * USDC, 0n, 900n * USDC, 100n]);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.pool.requestUsdc(1n)); // 0.000001 mock USDC
      assert.deepEqual(await balances(f, f.admin.address), [100n * USDC + 1n, 0n, 900n * USDC - 1n, 100n]);
      await send(f.pool.requestUsdc(2_500_000n)); // 2.5 mock USDC, still Year 0
      assert.deepEqual(await balances(f, f.admin.address), [102_500_001n, 0n, 897_499_999n, 100n]);
      await send(f.pool.advanceFiveYears());
      await send(f.pool.requestUsdc(7n * USDC)); // Year 5
      assert.deepEqual(await balances(f, f.admin.address), [109_500_001n, 0n, 890_499_999n, 100n]);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await expectRevert(f.pool.requestUsdc(1n * USDC), "Liquidity not initialized");
      await send(f.pool.initializeLiquidity());
      const before = await balances(f, f.admin.address);
      await expectRevert(f.pool.requestUsdc(0n), "Amount must be positive");
      await expectRevert(f.pool.requestUsdc(1_000n * USDC + 1n), "Insufficient USDC reserves");
      await expectRevert(f.pool.connect(f.other).requestUsdc(1n * USDC), "Only admin");
      assert.deepEqual(await balances(f, f.admin.address), before);
      assert.equal(await f.usdc.balanceOf(f.other.address), 0n);
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.pool.requestUsdc(900n * USDC));
      assert.deepEqual(await balances(f, f.admin.address), [1_000n * USDC, 0n, 0n, 100n]);
      await expectRevert(f.pool.requestUsdc(1n), "Insufficient USDC reserves");
      assert.deepEqual(await balances(f, f.admin.address), [1_000n * USDC, 0n, 0n, 100n]);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      assert.equal(await f.pool.pricePerLand(), 1n * USDC);
      await send(f.usdc.approve(f.poolAddress, 20n * USDC));
      await send(f.pool.buy(20n));
      assert.deepEqual(await balances(f, f.admin.address), [80n * USDC, 20n, 920n * USDC, 80n]);
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const { pool, usdc, land, admin, other, poolAddress } = f;
      // Buys (Year 0)
      await expectRevert(pool.buy(0n), "Amount must be positive");
      await send(usdc.approve(poolAddress, 20n * USDC - 1n));
      await expectRevert(pool.buy(20n), "Insufficient USDC allowance");
      await send(usdc.connect(other).approve(poolAddress, 50n * USDC));
      await expectRevert(pool.connect(other).buy(1n), "Insufficient USDC balance");
      await expectRevert(pool.buy(101n), "Insufficient LAND reserves");

      // Set up a LAND holder, then move to Year 5 for sells.
      await send(usdc.approve(poolAddress, 20n * USDC));
      await send(pool.buy(20n));
      await send(pool.advanceFiveYears());
      await expectRevert(pool.sell(0n), "Amount must be positive");
      await send(land.approve(poolAddress, 19n));
      await expectRevert(pool.sell(20n), "Insufficient LAND allowance");
      await send(land.connect(other).approve(poolAddress, 5n));
      await expectRevert(pool.connect(other).sell(1n), "Insufficient LAND balance");
      // Drain the pool down to 50 USDC: selling 20 LAND (100 USDC) must fail.
      await send(pool.requestUsdc(870n * USDC));
      assert.equal(await usdc.balanceOf(poolAddress), 50n * USDC);
      await send(land.approve(poolAddress, 20n));
      await expectRevert(pool.sell(20n), "Insufficient USDC reserves");
      assert.equal(await land.balanceOf(admin.address), 20n);
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const { pool, usdc, land, admin, other, poolAddress } = f;
      const snapshot = async () => [...(await balances(f, admin.address)), ...(await balances(f, other.address)).slice(0, 2)];

      let before = await snapshot();
      await expectRevert(pool.buy(10n), "Insufficient USDC allowance"); // no approval
      await expectRevert(pool.connect(other).buy(1n), "Insufficient USDC balance");
      await expectRevert(pool.sell(1n), "Selling only at Year 5");
      assert.deepEqual(await snapshot(), before);

      await send(usdc.approve(poolAddress, 20n * USDC));
      await send(pool.buy(20n));
      await send(pool.advanceFiveYears());

      before = await snapshot();
      await expectRevert(pool.sell(5n), "Insufficient LAND allowance"); // no approval
      await send(land.approve(poolAddress, 21n));
      await expectRevert(pool.sell(21n), "Insufficient LAND balance");
      await expectRevert(pool.buy(1n), "Buying only at Year 0");
      assert.deepEqual(await snapshot(), before);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.usdc.approve(f.poolAddress, 20n * USDC));
      await send(f.pool.buy(20n));
      const before = await balances(f, f.admin.address);
      await expectRevert(f.pool.connect(f.other).advanceFiveYears(), "Only admin");
      assert.equal(await f.pool.currentYear(), 0n);
      await send(f.pool.advanceFiveYears());
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
      assert.deepEqual(await balances(f, f.admin.address), before);
      assert.deepEqual(before, [80n * USDC, 20n, 920n * USDC, 80n]);
      await expectRevert(f.pool.advanceFiveYears(), "Already advanced");
      assert.equal(await f.pool.currentYear(), 5n);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await expectRevert(f.pool.buy(1n), "Liquidity not initialized");
      await expectRevert(f.pool.sell(1n), "Liquidity not initialized");
      await expectRevert(f.pool.advanceFiveYears(), "Liquidity not initialized");
      assert.equal(await f.pool.currentYear(), 0n);
    });
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.usdc.approve(f.poolAddress, 20n * USDC));
      await send(f.pool.buy(20n));
      await send(f.land.approve(f.poolAddress, 20n));
      await expectRevert(f.pool.sell(20n), "Selling only at Year 5");
      await send(f.pool.advanceFiveYears());
      await send(f.usdc.approve(f.poolAddress, 50n * USDC));
      await expectRevert(f.pool.buy(1n), "Buying only at Year 0");
      assert.deepEqual(await balances(f, f.admin.address), [80n * USDC, 20n, 920n * USDC, 80n]);
    });
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.usdc.approve(f.poolAddress, 20n * USDC));
      await send(f.pool.buy(20n));
      await send(f.pool.advanceFiveYears());
      await send(f.land.approve(f.poolAddress, 20n));
      await send(f.pool.sell(20n));
      assert.deepEqual(await balances(f, f.admin.address), [180n * USDC, 0n, 820n * USDC, 100n]);
      assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });
});
