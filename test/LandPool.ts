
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

const USDC = 1_000_000n;

async function balances(f: Awaited<ReturnType<typeof deployEmptyFixture>>) {
  return [
    await f.usdc.balanceOf(f.admin.address),
    await f.land.balanceOf(f.admin.address),
    await f.usdc.balanceOf(f.poolAddress),
    await f.land.balanceOf(f.poolAddress),
  ];
}

async function buyTwenty(f: Awaited<ReturnType<typeof deployFundedFixture>>) {
  await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
  await (await f.pool.buy(20n)).wait();
}

describe("STUDENT TODOs - completed tests", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    const f = await deployEmptyFixture();
    try {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), USDC);
      assert.equal(await f.pool.liquidityInitialized(), false);
    } finally { await f.connection.close(); }
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    const f = await deployEmptyFixture();
    try {
      const zero = f.ethers.ZeroAddress;
      assert.equal(await f.usdc.admin(), f.admin.address);
      assert.equal(await f.land.admin(), f.admin.address);
      await assert.rejects(f.ethers.deployContract("MockUSDC", [zero]));
      await assert.rejects(f.ethers.deployContract("LandToken", [zero]));
      await assert.rejects(f.ethers.deployContract("LandPool", [zero, await f.land.getAddress(), f.admin.address]));
      await assert.rejects(f.ethers.deployContract("LandPool", [await f.usdc.getAddress(), zero, f.admin.address]));
      await assert.rejects(f.ethers.deployContract("LandPool", [await f.usdc.getAddress(), await f.land.getAddress(), zero]));
      await assert.rejects(f.ethers.deployContract("LandPool", [await f.usdc.getAddress(), await f.usdc.getAddress(), f.admin.address]));
      // Create new unbound tokens to test every setPool guard.
      const u = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
      const l = await f.ethers.deployContract("LandToken", [f.admin.address]);
      await Promise.all([u.waitForDeployment(), l.waitForDeployment()]);
      await assert.rejects(u.connect(f.other).setPool(f.poolAddress));
      await assert.rejects(l.connect(f.other).setPool(f.poolAddress));
      await assert.rejects(u.setPool(zero));
      await assert.rejects(l.setPool(zero));
      await assert.rejects(u.setPool(f.other.address));
      await assert.rejects(l.setPool(f.other.address));
      await (await u.setPool(f.poolAddress)).wait();
      await (await l.setPool(f.poolAddress)).wait();
      assert.equal(await u.pool(), f.poolAddress);
      assert.equal(await l.pool(), f.poolAddress);
      await assert.rejects(u.setPool(f.poolAddress));
      await assert.rejects(l.setPool(f.poolAddress));
    } finally { await f.connection.close(); }
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    const f = await deployEmptyFixture();
    try {
      await assert.rejects(f.usdc.mintInitialSupply());
      await assert.rejects(f.land.mintInitialSupply());
      await assert.rejects(f.usdc.connect(f.other).mintInitialSupply());
      await assert.rejects(f.land.connect(f.other).mintInitialSupply());
      await (await f.pool.initializeLiquidity()).wait();
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);
      await assert.rejects(f.usdc.mintInitialSupply());
      await assert.rejects(f.land.mintInitialSupply());
      await assert.rejects(f.pool.initializeLiquidity());
    } finally { await f.connection.close(); }
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    const f = await deployEmptyFixture();
    try {
      await assert.rejects(f.pool.connect(f.other).initializeLiquidity());
      await (await f.pool.initializeLiquidity()).wait();
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.deepEqual(await balances(f), [0n, 0n, 1_000n * USDC, 100n]);
      await assert.rejects(f.pool.initializeLiquidity());
    } finally { await f.connection.close(); }
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const f = await deployEmptyFixture();
    try {
      // Deliberately do not bind the second token to this pool.
      const tempUsdc = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
      const tempLand = await f.ethers.deployContract("LandToken", [f.admin.address]);
      await Promise.all([tempUsdc.waitForDeployment(), tempLand.waitForDeployment()]);
      const brokenPool = await f.ethers.deployContract(
        "LandPool",
        [await tempUsdc.getAddress(), await tempLand.getAddress(), f.admin.address]
      );
      await brokenPool.waitForDeployment();
      const brokenAddress = await brokenPool.getAddress();
      await (await tempUsdc.setPool(brokenAddress)).wait();
      await assert.rejects(brokenPool.initializeLiquidity());
      assert.equal(await tempUsdc.totalSupply(), 0n);
      assert.equal(await tempLand.totalSupply(), 0n);
      assert.equal(await tempUsdc.supplyMinted(), false);
      assert.equal(await brokenPool.liquidityInitialized(), false);
      assert.equal(await tempUsdc.balanceOf(brokenAddress), 0n);
    } finally { await f.connection.close(); }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    const f = await deployFundedFixture();
    try {
      assert.deepEqual(await balances(f), [100n * USDC, 0n, 900n * USDC, 100n]);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    } finally { await f.connection.close(); }
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    const f = await deployFundedFixture();
    try {
      await (await f.pool.requestUsdc(1n)).wait();
      assert.equal(await f.usdc.balanceOf(f.admin.address), 100n * USDC + 1n);
      await (await f.pool.requestUsdc(2n * USDC)).wait();
      assert.equal(await f.usdc.balanceOf(f.admin.address), 102n * USDC + 1n);
      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(3n * USDC)).wait();
      assert.equal(await f.usdc.balanceOf(f.admin.address), 105n * USDC + 1n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 895n * USDC - 1n);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
    } finally { await f.connection.close(); }
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    const f = await deployEmptyFixture();
    try {
      await assert.rejects(f.pool.requestUsdc(USDC));
      await (await f.pool.initializeLiquidity()).wait();
      await assert.rejects(f.pool.requestUsdc(0n));
      await assert.rejects(f.pool.connect(f.other).requestUsdc(USDC));
      await assert.rejects(f.pool.requestUsdc(1_001n * USDC));
      assert.deepEqual(await balances(f), [0n, 0n, 1_000n * USDC, 100n]);
    } finally { await f.connection.close(); }
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    const f = await deployEmptyFixture();
    try {
      await (await f.pool.initializeLiquidity()).wait();
      await (await f.pool.requestUsdc(1_000n * USDC)).wait();
      assert.deepEqual(await balances(f), [1_000n * USDC, 0n, 0n, 100n]);
      await assert.rejects(f.pool.requestUsdc(1n));
      assert.deepEqual(await balances(f), [1_000n * USDC, 0n, 0n, 100n]);
    } finally { await f.connection.close(); }
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    const f = await deployFundedFixture();
    try {
      await buyTwenty(f);
      assert.deepEqual(await balances(f), [80n * USDC, 20n, 920n * USDC, 80n]);
    } finally { await f.connection.close(); }
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    const f = await deployFundedFixture();
    try {
      await assert.rejects(f.pool.buy(0n));
      await assert.rejects(f.pool.buy(20n));
      await (await f.usdc.approve(f.poolAddress, 101n * USDC)).wait();
      await assert.rejects(f.pool.buy(101n));
      await (await f.usdc.approve(f.poolAddress, 99n * USDC)).wait();
      await assert.rejects(f.pool.buy(100n));
      await (await f.usdc.approve(f.poolAddress, 200n * USDC)).wait();
      await assert.rejects(f.pool.buy(101n));
      await (await f.usdc.transfer(f.other.address, 50n * USDC)).wait();
      await assert.rejects(f.pool.buy(75n));
    } finally { await f.connection.close(); }
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    const f = await deployFundedFixture();
    try {
      const beforeBuy = await balances(f);
      await assert.rejects(f.pool.buy(10n));
      assert.deepEqual(await balances(f), beforeBuy);
      await buyTwenty(f);
      await (await f.pool.advanceFiveYears()).wait();
      const beforeSell = await balances(f);
      await assert.rejects(f.pool.sell(20n));
      assert.deepEqual(await balances(f), beforeSell);
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await assert.rejects(f.pool.sell(200n));
      assert.deepEqual(await balances(f), beforeSell);
    } finally { await f.connection.close(); }
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    const f = await deployFundedFixture();
    try {
      const before = await balances(f);
      await assert.rejects(f.pool.connect(f.other).advanceFiveYears());
      await (await f.pool.advanceFiveYears()).wait();
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
      assert.deepEqual(await balances(f), before);
      await assert.rejects(f.pool.advanceFiveYears());
      assert.deepEqual(await balances(f), before);
    } finally { await f.connection.close(); }
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    const f = await deployEmptyFixture();
    try {
      await assert.rejects(f.pool.buy(1n));
      await assert.rejects(f.pool.sell(1n));
      await assert.rejects(f.pool.advanceFiveYears());
      await (await f.pool.initializeLiquidity()).wait();
      await assert.rejects(f.pool.sell(1n));
      await (await f.pool.advanceFiveYears()).wait();
      await assert.rejects(f.pool.buy(1n));
    } finally { await f.connection.close(); }
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    const f = await deployFundedFixture();
    try {
      await buyTwenty(f);
      await (await f.pool.advanceFiveYears()).wait();
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.sell(20n)).wait();
      assert.deepEqual(await balances(f), [180n * USDC, 0n, 820n * USDC, 100n]);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    } finally { await f.connection.close(); }
  });
});