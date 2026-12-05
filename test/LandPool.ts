import assert from "node:assert/strict";
import { describe, it } from "node:test";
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

const U = 10n ** 6n; // one mock USDC in base units
const usdcUnits = (n: bigint) => n * U;

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

async function withFixture(make: () => Promise<Fixture>, body: (f: Fixture) => Promise<void>) {
  const f = await make();
  try {
    await body(f);
  } finally {
    await f.connection.close();
  }
}

async function balances(f: Fixture, wallet: string) {
  return {
    walletUsdc: await f.usdc.balanceOf(wallet),
    walletLand: await f.land.balanceOf(wallet),
    poolUsdc: await f.usdc.balanceOf(f.poolAddress),
    poolLand: await f.land.balanceOf(f.poolAddress),
  };
}

async function expectRevert(promise: Promise<unknown>, reason?: string) {
  await assert.rejects(promise, (err: any) => {
    if (reason) assert.match(String(err?.message ?? err), new RegExp(reason));
    return true;
  });
}

describe("LandPool assignment", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.deepEqual(await balances(f, f.admin.address), { walletUsdc: 0n, walletLand: 0n, poolUsdc: 0n, poolLand: 0n });
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), U);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { ethers, admin, other, usdc, land, poolAddress } = f;
      const Z = ethers.ZeroAddress;
      const u = await usdc.getAddress();
      const l = await land.getAddress();
      await expectRevert(ethers.deployContract("MockUSDC", [Z]), "Zero admin");
      await expectRevert(ethers.deployContract("LandToken", [Z]), "Zero admin");
      await expectRevert(ethers.deployContract("LandPool", [Z, l, admin.address]), "Zero USDC");
      await expectRevert(ethers.deployContract("LandPool", [u, Z, admin.address]), "Zero LAND");
      await expectRevert(ethers.deployContract("LandPool", [u, l, Z]), "Zero admin");
      await expectRevert(ethers.deployContract("LandPool", [u, u, admin.address]), "Identical");

      // Already bound in the fixture: second bind fails.
      assert.equal(await usdc.pool(), poolAddress);
      assert.equal(await land.pool(), poolAddress);
      await expectRevert(usdc.setPool(poolAddress), "Pool already set");
      await expectRevert(land.setPool(poolAddress), "Pool already set");

      // Fresh tokens: non-admin, zero address and non-contract are rejected.
      for (const name of ["MockUSDC", "LandToken"]) {
        const t = await ethers.deployContract(name, [admin.address]);
        await expectRevert(t.connect(other).setPool(poolAddress), "Only admin");
        await expectRevert(t.setPool(Z), "Zero pool");
        await expectRevert(t.setPool(other.address), "must be a contract");
        assert.equal(await t.pool(), Z);
        await (await t.setPool(poolAddress)).wait();
        assert.equal(await t.pool(), poolAddress);
      }
    });
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { usdc, land, pool, other } = f;
      for (const t of [usdc, land]) {
        await expectRevert(t.mintInitialSupply(), "Only pool");
        await expectRevert(t.connect(other).mintInitialSupply(), "Only pool");
      }
      await (await pool.initializeLiquidity()).wait();
      assert.equal(await usdc.totalSupply(), usdcUnits(1_000n));
      assert.equal(await land.totalSupply(), 100n);
      assert.equal(await usdc.supplyMinted(), true);
      assert.equal(await land.supplyMinted(), true);
      // The pool can't trigger a second mint either.
      await expectRevert(pool.initializeLiquidity(), "Already initialized");
      for (const t of [usdc, land]) await expectRevert(t.mintInitialSupply(), "Only pool");
      assert.equal(await usdc.totalSupply(), usdcUnits(1_000n));
      assert.equal(await land.totalSupply(), 100n);
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await expectRevert(f.pool.connect(f.other).initializeLiquidity(), "Only admin");
      assert.equal(await f.pool.liquidityInitialized(), false);
      await (await f.pool.initializeLiquidity()).wait();
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 0n, walletLand: 0n, poolUsdc: usdcUnits(1_000n), poolLand: 100n,
      });
      await expectRevert(f.pool.initializeLiquidity(), "Already initialized");
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const connection = await network.connect();
    try {
      const { ethers } = connection;
      const [admin] = await ethers.getSigners();
      // Case A: LAND not bound to the pool -> the LAND mint fails after the USDC mint.
      // Case B: USDC not bound -> the first mint fails.
      for (const bindUsdc of [true, false]) {
        const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
        const land = await ethers.deployContract("LandToken", [admin.address]);
        const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
        const poolAddress = await pool.getAddress();
        if (bindUsdc) await (await usdc.setPool(poolAddress)).wait();
        else await (await land.setPool(poolAddress)).wait();
        await expectRevert(pool.initializeLiquidity(), "Pool not set");
        assert.equal(await usdc.totalSupply(), 0n);
        assert.equal(await land.totalSupply(), 0n);
        assert.equal(await usdc.supplyMinted(), false);
        assert.equal(await land.supplyMinted(), false);
        assert.equal(await pool.liquidityInitialized(), false);
      }
    } finally {
      await connection.close();
    }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: usdcUnits(100n), walletLand: 0n, poolUsdc: usdcUnits(900n), poolLand: 100n,
      });
      assert.equal(await f.usdc.totalSupply(), usdcUnits(1_000n));
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const me = f.admin.address;
      await (await f.pool.requestUsdc(1n)).wait();
      assert.equal(await f.usdc.balanceOf(me), usdcUnits(100n) + 1n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), usdcUnits(900n) - 1n);
      await (await f.pool.requestUsdc(2_500_000n)).wait(); // 2.5 USDC, Year 0 repeat
      assert.equal(await f.usdc.balanceOf(me), usdcUnits(100n) + 2_500_001n);
      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(usdcUnits(10n))).wait(); // Year 5
      assert.equal(await f.usdc.balanceOf(me), usdcUnits(110n) + 2_500_001n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), usdcUnits(890n) - 2_500_001n);
      assert.equal(await f.usdc.totalSupply(), usdcUnits(1_000n));
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await expectRevert(f.pool.requestUsdc(usdcUnits(1n)), "Liquidity not initialized");
      await (await f.pool.initializeLiquidity()).wait();
      await expectRevert(f.pool.requestUsdc(0n), "Amount must be positive");
      await expectRevert(f.pool.requestUsdc(usdcUnits(1_000n) + 1n), "Insufficient USDC reserves");
      await expectRevert(f.pool.connect(f.other).requestUsdc(usdcUnits(1n)), "Only admin");
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 0n, walletLand: 0n, poolUsdc: usdcUnits(1_000n), poolLand: 100n,
      });
      assert.equal(await f.usdc.balanceOf(f.other.address), 0n);
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.pool.requestUsdc(usdcUnits(900n))).wait();
      const after = await balances(f, f.admin.address);
      assert.deepEqual(after, { walletUsdc: usdcUnits(1_000n), walletLand: 0n, poolUsdc: 0n, poolLand: 100n });
      await expectRevert(f.pool.requestUsdc(1n), "Insufficient USDC reserves");
      assert.deepEqual(await balances(f, f.admin.address), after);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.usdc.approve(f.poolAddress, 20n * U)).wait();
      await (await f.pool.buy(20n)).wait();
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: usdcUnits(80n), walletLand: 20n, poolUsdc: usdcUnits(920n), poolLand: 80n,
      });
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const { pool, usdc, land, poolAddress, other } = f;
      // Buy side (Year 0)
      await expectRevert(pool.buy(0n), "Amount must be positive");
      await (await usdc.approve(poolAddress, 19n * U)).wait();
      await expectRevert(pool.buy(20n), "Insufficient USDC allowance");
      await (await usdc.connect(other).approve(poolAddress, 20n * U)).wait();
      await expectRevert(pool.connect(other).buy(20n), "Insufficient USDC balance");
      await expectRevert(pool.buy(101n), "Insufficient LAND reserves");
      // Buy 20 LAND for the sell-side checks.
      await (await usdc.approve(poolAddress, 20n * U)).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      // Sell side (Year 5)
      await expectRevert(pool.sell(0n), "Amount must be positive");
      await (await land.approve(poolAddress, 10n)).wait();
      await expectRevert(pool.sell(20n), "Insufficient LAND allowance");
      await (await land.approve(poolAddress, 21n)).wait();
      await expectRevert(pool.sell(21n), "Insufficient LAND balance");
      // Drain pool USDC so 20 LAND (100 USDC) can't be paid.
      await (await pool.requestUsdc(usdcUnits(830n))).wait(); // pool keeps 90 USDC
      await expectRevert(pool.sell(20n), "Insufficient USDC reserves");
      assert.equal(await land.balanceOf(f.admin.address), 20n);
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const { pool, usdc, land, poolAddress, admin } = f;
      const before = await balances(f, admin.address);
      await expectRevert(pool.buy(20n)); // no approval
      await (await usdc.approve(poolAddress, 200n * U)).wait();
      await expectRevert(pool.buy(200n)); // too much
      await expectRevert(pool.sell(1n)); // wrong year
      assert.deepEqual(await balances(f, admin.address), before);

      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      const mid = await balances(f, admin.address);
      await expectRevert(pool.sell(20n)); // no LAND approval
      await (await land.approve(poolAddress, 50n)).wait();
      await expectRevert(pool.sell(50n)); // more than wallet holds
      await expectRevert(pool.buy(1n)); // wrong year
      assert.deepEqual(await balances(f, admin.address), mid);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const before = await balances(f, f.admin.address);
      await expectRevert(f.pool.connect(f.other).advanceFiveYears(), "Only admin");
      assert.equal(await f.pool.currentYear(), 0n);
      await (await f.pool.advanceFiveYears()).wait();
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * U);
      assert.deepEqual(await balances(f, f.admin.address), before);
      await expectRevert(f.pool.advanceFiveYears(), "Already advanced");
      assert.equal(await f.pool.currentYear(), 5n);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { pool } = f;
      await expectRevert(pool.buy(1n), "Liquidity not initialized");
      await expectRevert(pool.sell(1n), "Liquidity not initialized");
      await expectRevert(pool.advanceFiveYears(), "Liquidity not initialized");
      assert.equal(await pool.currentYear(), 0n);

      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(usdcUnits(100n))).wait();
      await (await f.usdc.approve(f.poolAddress, 20n * U)).wait();
      await (await pool.buy(20n)).wait();
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await expectRevert(pool.sell(20n), "Selling only at Year 5");

      await (await pool.advanceFiveYears()).wait();
      await expectRevert(pool.buy(1n), "Buying only at Year 0");
      await expectRevert(pool.initializeLiquidity(), /Only at Year 0|Already initialized/.source);
    });
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const { pool, usdc, land, poolAddress, admin } = f;
      await (await usdc.approve(poolAddress, 20n * U)).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      await (await land.approve(poolAddress, 20n)).wait();
      await (await pool.sell(20n)).wait();
      assert.deepEqual(await balances(f, admin.address), {
        walletUsdc: usdcUnits(180n), walletLand: 0n, poolUsdc: usdcUnits(820n), poolLand: 100n,
      });
      // Supplies never change after initialization.
      assert.equal(await usdc.totalSupply(), usdcUnits(1_000n));
      assert.equal(await land.totalSupply(), 100n);
    });
  });
});
