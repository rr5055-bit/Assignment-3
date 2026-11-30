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

async function balances(f: Awaited<ReturnType<typeof deployEmptyFixture>>) {
  return Promise.all([
    f.usdc.balanceOf(f.admin.address), f.land.balanceOf(f.admin.address),
    f.usdc.balanceOf(f.poolAddress), f.land.balanceOf(f.poolAddress),
  ]);
}

async function withFixture(funded: boolean, check: (f: Awaited<ReturnType<typeof deployEmptyFixture>>) => Promise<void>) {
  const f = funded ? await deployFundedFixture() : await deployEmptyFixture();
  try { await check(f); } finally { await f.connection.close(); }
}

describe("LAND pool", () => {
  it("starts empty with the specified decimals and Year 0", async () => withFixture(false, async f => {
    assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
    assert.equal(await f.usdc.totalSupply(), 0n);
    assert.equal(await f.land.totalSupply(), 0n);
    assert.equal(await f.usdc.decimals(), 6n);
    assert.equal(await f.land.decimals(), 0n);
    assert.equal(await f.pool.currentYear(), 0n);
    assert.equal(await f.pool.pricePerLand(), 1_000_000n);
    assert.equal(await f.pool.liquidityInitialized(), false);
  }));

  it("validates addresses and allows only one admin pool binding", async () => withFixture(false, async f => {
    const zero = f.ethers.ZeroAddress;
    await assert.rejects(f.ethers.deployContract("MockUSDC", [zero]));
    await assert.rejects(f.ethers.deployContract("LandToken", [zero]));
    await assert.rejects(f.ethers.deployContract("LandPool", [zero, await f.land.getAddress(), f.admin.address]));
    await assert.rejects(f.ethers.deployContract("LandPool", [await f.usdc.getAddress(), await f.usdc.getAddress(), f.admin.address]));
    for (const token of [f.usdc, f.land]) {
      await assert.rejects(token.connect(f.other).setPool(f.other.address));
      await assert.rejects(token.setPool(zero));
      await assert.rejects(token.setPool(f.other.address));
      assert.equal(await token.pool(), f.poolAddress);
    }
  }));

  it("lets only the pool mint each fixed supply once", async () => withFixture(false, async f => {
    await assert.rejects(f.usdc.mintInitialSupply());
    await assert.rejects(f.land.mintInitialSupply());
    await (await f.pool.initializeLiquidity()).wait();
    await assert.rejects(f.usdc.mintInitialSupply());
    await assert.rejects(f.land.mintInitialSupply());
    assert.equal(await f.usdc.totalSupply(), 1_000_000_000n);
    assert.equal(await f.land.totalSupply(), 100n);
  }));

  it("initializes once for the admin, with supply in the pool", async () => withFixture(false, async f => {
    await assert.rejects(f.pool.connect(f.other).initializeLiquidity());
    await (await f.pool.initializeLiquidity()).wait();
    assert.deepEqual(await balances(f), [0n, 0n, 1_000_000_000n, 100n]);
    assert.equal(await f.pool.liquidityInitialized(), true);
    await assert.rejects(f.pool.initializeLiquidity());
  }));

  it("rolls back both mints if the second token rejects initialization", async () => {
    const connection = await network.connect();
    try {
      const { ethers } = connection;
      const [admin] = await ethers.getSigners();
      const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
      const land = await ethers.deployContract("LandToken", [admin.address]);
      const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
      await (await usdc.setPool(await pool.getAddress())).wait();
      await (await land.setPool(admin.address)).wait();
      await assert.rejects(pool.initializeLiquidity());
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await pool.liquidityInitialized(), false);
    } finally { await connection.close(); }
  });

  it("requests 100 USDC without changing total supply", async () => withFixture(true, async f => {
    assert.deepEqual(await balances(f), [100_000_000n, 0n, 900_000_000n, 100n]);
    assert.equal(await f.usdc.totalSupply(), 1_000_000_000n);
  }));

  it("supports one base unit and repeated requests in both years", async () => withFixture(true, async f => {
    await (await f.pool.requestUsdc(1n)).wait();
    await (await f.pool.advanceFiveYears()).wait();
    await (await f.pool.requestUsdc(1n)).wait();
    assert.deepEqual(await balances(f), [100_000_002n, 0n, 899_999_998n, 100n]);
  }));

  it("rejects invalid requests before and after initialization", async () => withFixture(false, async f => {
    await assert.rejects(f.pool.requestUsdc(1n));
    await (await f.pool.initializeLiquidity()).wait();
    await assert.rejects(f.pool.requestUsdc(0n));
    await assert.rejects(f.pool.requestUsdc(1_000_000_001n));
    await assert.rejects(f.pool.connect(f.other).requestUsdc(1n));
    assert.deepEqual(await balances(f), [0n, 0n, 1_000_000_000n, 100n]);
  }));

  it("can request the entire reserve but nothing more", async () => withFixture(false, async f => {
    await (await f.pool.initializeLiquidity()).wait();
    await (await f.pool.requestUsdc(1_000_000_000n)).wait();
    await assert.rejects(f.pool.requestUsdc(1n));
    assert.deepEqual(await balances(f), [1_000_000_000n, 0n, 0n, 100n]);
  }));

  it("buys 20 LAND for 20 USDC at Year 0", async () => withFixture(true, async f => {
    await (await f.usdc.approve(f.poolAddress, 20_000_000n)).wait();
    await (await f.pool.buy(20n)).wait();
    assert.deepEqual(await balances(f), [80_000_000n, 20n, 920_000_000n, 80n]);
  }));

  it("rejects zero buys and insufficient allowance, balance, or reserves", async () => withFixture(true, async f => {
    await assert.rejects(f.pool.buy(0n));
    await assert.rejects(f.pool.buy(20n));
    await (await f.usdc.approve(f.poolAddress, 19_000_000n)).wait();
    await assert.rejects(f.pool.buy(20n));
    await assert.rejects(f.pool.buy(101n));
    await (await f.usdc.approve(f.poolAddress, 100_000_000n)).wait();
    await (await f.usdc.transfer(f.other.address, 1n)).wait();
    await assert.rejects(f.pool.buy(100n));
    assert.deepEqual(await balances(f), [99_999_999n, 0n, 900_000_000n, 100n]);
  }));

  it("leaves balances unchanged after failed buys and sells", async () => withFixture(true, async f => {
    const beforeBuy = await balances(f);
    await assert.rejects(f.pool.buy(20n));
    assert.deepEqual(await balances(f), beforeBuy);
    await (await f.usdc.approve(f.poolAddress, 20_000_000n)).wait();
    await (await f.pool.buy(20n)).wait();
    await (await f.pool.advanceFiveYears()).wait();
    const beforeSell = await balances(f);
    await assert.rejects(f.pool.sell(0n));
    await assert.rejects(f.pool.sell(20n));
    await assert.rejects(f.pool.sell(21n));
    await assert.rejects(f.pool.sell(185n));
    assert.deepEqual(await balances(f), beforeSell);
  }));

  it("advances once for the admin without moving tokens", async () => withFixture(true, async f => {
    const before = await balances(f);
    await assert.rejects(f.pool.connect(f.other).advanceFiveYears());
    await (await f.pool.advanceFiveYears()).wait();
    assert.equal(await f.pool.currentYear(), 5n);
    assert.equal(await f.pool.pricePerLand(), 5_000_000n);
    assert.deepEqual(await balances(f), before);
    await assert.rejects(f.pool.advanceFiveYears());
  }));

  it("enforces the trading phase and initialization", async () => withFixture(false, async f => {
    await assert.rejects(f.pool.buy(1n));
    await assert.rejects(f.pool.sell(1n));
    await assert.rejects(f.pool.advanceFiveYears());
    await (await f.pool.initializeLiquidity()).wait();
    await assert.rejects(f.pool.sell(1n));
    await (await f.pool.advanceFiveYears()).wait();
    await assert.rejects(f.pool.buy(1n));
  }));

  it("sells 20 LAND for 100 USDC and reaches the final balances", async () => withFixture(true, async f => {
    await (await f.usdc.approve(f.poolAddress, 20_000_000n)).wait();
    await (await f.pool.buy(20n)).wait();
    await (await f.pool.advanceFiveYears()).wait();
    await (await f.land.approve(f.poolAddress, 20n)).wait();
    await (await f.pool.sell(20n)).wait();
    assert.deepEqual(await balances(f), [180_000_000n, 0n, 820_000_000n, 100n]);
  }));
});
