import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { network } from "hardhat";

const USDC = 10n ** 6n;

export async function deployEmptyFixture(bind = { usdc: true, land: true }) {
  const connection = await network.create();
  try {
    const { ethers } = connection;
    const [admin, other] = await ethers.getSigners();
    const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
    const land = await ethers.deployContract("LandToken", [admin.address]);
    await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);
    const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
    await pool.waitForDeployment();
    const poolAddress = await pool.getAddress();
    if (bind.usdc) await (await usdc.setPool(poolAddress)).wait();
    if (bind.land) await (await land.setPool(poolAddress)).wait();
    return { connection, ethers, admin, other, usdc, land, pool, poolAddress };
  } catch (error) {
    await connection.close();
    throw error;
  }
}

export async function deployFundedFixture() {
  const fixture = await deployEmptyFixture();
  try {
    await (await fixture.pool.initializeLiquidity()).wait();
    await (await fixture.pool.requestUsdc(100n * USDC)).wait();
    return fixture;
  } catch (error) {
    await fixture.connection.close();
    throw error;
  }
}

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

async function setup(t: TestContext, deploy: () => Promise<Fixture> = deployEmptyFixture) {
  const fixture = await deploy();
  t.after(() => fixture.connection.close());
  return fixture;
}

// Ordered as in the assignment: wallet USDC, wallet LAND, pool USDC, pool LAND.
function balances({ usdc, land, admin, poolAddress }: Fixture) {
  return Promise.all([
    usdc.balanceOf(admin.address), land.balanceOf(admin.address),
    usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
  ]);
}

async function buyTwenty({ usdc, pool, poolAddress }: Fixture) {
  await (await usdc.approve(poolAddress, 20n * USDC)).wait();
  await (await pool.buy(20n)).wait();
}

describe("LAND exchange", () => {
  it("starts empty at Year 0 with the configured tokens, decimals and price", async (t) => {
    const f = await setup(t);
    assert.equal(await f.pool.admin(), f.admin.address);
    assert.equal(await f.pool.usdc(), await f.usdc.getAddress());
    assert.equal(await f.pool.land(), await f.land.getAddress());
    assert.equal(await f.usdc.decimals(), 6n);
    assert.equal(await f.land.decimals(), 0n);
    for (const token of [f.usdc, f.land]) {
      assert.equal(await token.admin(), f.admin.address);
      assert.equal(await token.totalSupply(), 0n);
      assert.equal(await token.supplyMinted(), false);
    }
    assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
    assert.equal(await f.pool.currentYear(), 0n);
    assert.equal(await f.pool.pricePerLand(), USDC);
    assert.equal(await f.pool.liquidityInitialized(), false);
  });

  it("rejects invalid constructor arguments and permits only a one-time admin binding to a contract", async (t) => {
    const f = await setup(t, () => deployEmptyFixture({ usdc: false, land: false }));
    const { ethers, usdc, land, poolAddress, admin, other } = f;
    const zero = ethers.ZeroAddress;
    const u = await usdc.getAddress();
    const l = await land.getAddress();
    for (const tokenName of ["MockUSDC", "LandToken"]) {
      await assert.rejects(ethers.deployContract(tokenName, [zero]), /revert/i);
    }
    for (const args of [[zero, l, admin.address], [u, zero, admin.address], [u, l, zero], [u, u, admin.address]]) {
      await assert.rejects(ethers.deployContract("LandPool", args), /revert/i);
    }
    for (const token of [usdc, land]) {
      assert.equal(await token.pool(), zero);
      await assert.rejects(token.connect(other).setPool(poolAddress), /revert/i);
      await assert.rejects(token.setPool(zero), /revert/i);
      await assert.rejects(token.setPool(other.address), /revert/i);
      await (await token.setPool(poolAddress)).wait();
      await assert.rejects(token.setPool(u), /revert/i);
      assert.equal(await token.pool(), poolAddress);
    }
  });

  it("allows only the bound pool to mint each exact supply, once", async (t) => {
    const f = await setup(t);
    for (const token of [f.usdc, f.land]) {
      await assert.rejects(token.mintInitialSupply(), /revert/i);
      await assert.rejects(token.connect(f.other).mintInitialSupply(), /revert/i);
    }
    await (await f.pool.initializeLiquidity()).wait();
    // A read-only call from the pool address isolates the token's own one-time guard.
    for (const [token, supply] of [[f.usdc, 1_000n * USDC], [f.land, 100n]] as const) {
      assert.equal(await token.supplyMinted(), true);
      assert.equal(await token.totalSupply(), supply);
      assert.equal(await token.balanceOf(f.poolAddress), supply);
      await assert.rejects(token.connect(f.ethers.provider).mintInitialSupply.staticCall({ from: f.poolAddress }), /revert/i);
    }
  });

  it("only allows the admin to initialize once and credits both supplies to the pool", async (t) => {
    const f = await setup(t);
    await assert.rejects(f.pool.connect(f.other).initializeLiquidity(), /revert/i);
    assert.equal(await f.pool.liquidityInitialized(), false);
    await (await f.pool.initializeLiquidity()).wait();
    assert.equal(await f.pool.liquidityInitialized(), true);
    await assert.rejects(f.pool.initializeLiquidity(), /revert/i);
    assert.deepEqual(await balances(f), [0n, 0n, 1_000n * USDC, 100n]);
  });

  it("rolls back initialization when either mint fails and can retry after binding the missing token", async (t) => {
    for (const missing of ["usdc", "land"] as const) {
      const f = await setup(t, () => deployEmptyFixture({ usdc: missing !== "usdc", land: missing !== "land" }));
      await assert.rejects(f.pool.initializeLiquidity(), /revert/i);
      assert.equal(await f.pool.liquidityInitialized(), false);
      for (const token of [f.usdc, f.land]) {
        assert.equal(await token.supplyMinted(), false);
        assert.equal(await token.totalSupply(), 0n);
      }
      assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
      await (await f[missing].setPool(f.poolAddress)).wait();
      await (await f.pool.initializeLiquidity()).wait();
      assert.deepEqual(await balances(f), [0n, 0n, 1_000n * USDC, 100n]);
    }
  });

  it("transfers 100 USDC from the pool without changing either total supply", async (t) => {
    const f = await setup(t, deployFundedFixture);
    assert.deepEqual(await balances(f), [100n * USDC, 0n, 900n * USDC, 100n]);
    assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
    assert.equal(await f.land.totalSupply(), 100n);
  });

  it("transfers exact base units on repeated requests in both years", async (t) => {
    const f = await setup(t);
    await (await f.pool.initializeLiquidity()).wait();
    await (await f.pool.requestUsdc(1n)).wait();
    assert.deepEqual(await balances(f), [1n, 0n, 1_000n * USDC - 1n, 100n]);
    await (await f.pool.requestUsdc(3n * USDC)).wait();
    await (await f.pool.advanceFiveYears()).wait();
    await (await f.pool.requestUsdc(2n)).wait();
    const requested = 3n * USDC + 3n;
    assert.deepEqual(await balances(f), [requested, 0n, 1_000n * USDC - requested, 100n]);
  });

  it("rejects uninitialized, unauthorized, zero and over-reserve requests", async (t) => {
    const f = await setup(t);
    await assert.rejects(f.pool.requestUsdc(1n), /revert/i);
    await (await f.pool.initializeLiquidity()).wait();
    await assert.rejects(f.pool.connect(f.other).requestUsdc(1n), /revert/i);
    await assert.rejects(f.pool.requestUsdc(0n), /revert/i);
    await assert.rejects(f.pool.requestUsdc(1_000n * USDC + 1n), /revert/i);
    assert.deepEqual(await balances(f), [0n, 0n, 1_000n * USDC, 100n]);
  });

  it("allows an exact-reserve request and preserves balances on the next failed request", async (t) => {
    const f = await setup(t);
    await (await f.pool.initializeLiquidity()).wait();
    await (await f.pool.requestUsdc(1_000n * USDC)).wait();
    const drained = [1_000n * USDC, 0n, 0n, 100n];
    assert.deepEqual(await balances(f), drained);
    await assert.rejects(f.pool.requestUsdc(1n), /revert/i);
    assert.deepEqual(await balances(f), drained);
  });

  it("buys 20 LAND for 20 approved USDC at Year 0", async (t) => {
    const f = await setup(t, deployFundedFixture);
    await buyTwenty(f);
    assert.deepEqual(await balances(f), [80n * USDC, 20n, 920n * USDC, 80n]);
    assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
  });

  it("rejects zero trades, short allowances, insufficient wallet funds and insufficient reserves", async (t) => {
    const f = await setup(t, deployFundedFixture);
    const { pool, poolAddress, usdc, land, other } = f;
    await assert.rejects(pool.buy(0n), /revert/i);
    await (await usdc.approve(poolAddress, USDC - 1n)).wait();
    await assert.rejects(pool.buy(1n), /revert/i);
    await (await usdc.connect(other).approve(poolAddress, USDC)).wait();
    await assert.rejects(pool.connect(other).buy(1n), /revert/i); // Approved, but wallet has zero USDC.
    await (await pool.requestUsdc(USDC)).wait();
    await (await usdc.approve(poolAddress, 101n * USDC)).wait();
    await assert.rejects(pool.buy(101n), /revert/i); // Wallet can pay; pool holds only 100 LAND.
    await buyTwenty(f);
    await (await pool.advanceFiveYears()).wait();
    await assert.rejects(pool.sell(0n), /revert/i);
    await (await land.approve(poolAddress, 19n)).wait();
    await assert.rejects(pool.sell(20n), /revert/i);
    await (await land.approve(poolAddress, 21n)).wait();
    await assert.rejects(pool.sell(21n), /revert/i); // Approved, but wallet has only 20 LAND.
    await (await pool.requestUsdc(await usdc.balanceOf(poolAddress))).wait();
    await assert.rejects(pool.sell(1n), /revert/i); // Wallet has LAND; pool has zero USDC.
  });

  it("keeps all four balances unchanged on a failed buy and a failed sell", async (t) => {
    const f = await setup(t, deployFundedFixture);
    const beforeBuy = await balances(f);
    await assert.rejects(f.pool.buy(20n), /revert/i);
    assert.deepEqual(await balances(f), beforeBuy);
    await buyTwenty(f);
    await (await f.pool.advanceFiveYears()).wait();
    const beforeSell = await balances(f);
    await assert.rejects(f.pool.sell(20n), /revert/i);
    assert.deepEqual(await balances(f), beforeSell);
  });

  it("only lets the admin advance once, changes the price, and preserves balances", async (t) => {
    const f = await setup(t, deployFundedFixture);
    await buyTwenty(f);
    const before = await balances(f);
    await assert.rejects(f.pool.connect(f.other).advanceFiveYears(), /revert/i);
    assert.equal(await f.pool.currentYear(), 0n);
    assert.equal(await f.pool.pricePerLand(), USDC);
    await (await f.pool.advanceFiveYears()).wait();
    assert.equal(await f.pool.currentYear(), 5n);
    assert.equal(await f.pool.pricePerLand(), 5n * USDC);
    await assert.rejects(f.pool.advanceFiveYears(), /revert/i);
    assert.deepEqual(await balances(f), before);
  });

  it("rejects trades and advancement before initialization, selling at Year 0 and buying at Year 5", async (t) => {
    const f = await setup(t);
    await assert.rejects(f.pool.buy(1n), /revert/i);
    await assert.rejects(f.pool.sell(1n), /revert/i);
    await assert.rejects(f.pool.advanceFiveYears(), /revert/i);
    await (await f.pool.initializeLiquidity()).wait();
    await (await f.pool.requestUsdc(100n * USDC)).wait();
    await buyTwenty(f);
    await (await f.land.approve(f.poolAddress, 1n)).wait();
    await assert.rejects(f.pool.sell(1n), /revert/i);
    await (await f.pool.advanceFiveYears()).wait();
    await (await f.usdc.approve(f.poolAddress, 5n * USDC)).wait();
    await assert.rejects(f.pool.buy(1n), /revert/i);
  });

  it("sells 20 approved LAND for 100 USDC at Year 5 and verifies the final balances", async (t) => {
    const f = await setup(t, deployFundedFixture);
    await buyTwenty(f);
    await (await f.pool.advanceFiveYears()).wait();
    await (await f.land.approve(f.poolAddress, 20n)).wait();
    await (await f.pool.sell(20n)).wait();
    assert.deepEqual(await balances(f), [180n * USDC, 0n, 820n * USDC, 100n]);
    assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
    assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
    assert.equal(await f.land.totalSupply(), 100n);
  });
});
