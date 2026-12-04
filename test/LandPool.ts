import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

// Reusable fresh deployment. Only call after implementing token/funding TODOs.
export async function deployEmptyFixture(bindTokens = true) {
  const connection = await network.connect();
  const { ethers } = connection;
  const [admin, other] = await ethers.getSigners();
  const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
  const land = await ethers.deployContract("LandToken", [admin.address]);
  await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);
  const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
  await pool.waitForDeployment();
  const poolAddress = await pool.getAddress();
  if (bindTokens) {
    await (await usdc.setPool(poolAddress)).wait();
    await (await land.setPool(poolAddress)).wait();
  }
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

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

function balances({ admin, usdc, land, poolAddress }: Fixture) {
  return Promise.all([
    usdc.balanceOf(admin.address),
    land.balanceOf(admin.address),
    usdc.balanceOf(poolAddress),
    land.balanceOf(poolAddress),
  ]);
}

async function buyTwenty({ usdc, pool, poolAddress }: Fixture) {
  await (await usdc.approve(poolAddress, 20n * USDC)).wait();
  await (await pool.buy(20n)).wait();
}

describe("LandPool", () => {
  // TODO(student): replace each it.todo with an async test and real assertions.
  // Use node:assert/strict; assert.rejects for reverts; use bigint balances.
  it("starts with zero supplies and balances, Year 0, and the correct decimals", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      assert.equal(await usdc.decimals(), 6n);
      assert.equal(await land.decimals(), 0n);
      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.liquidityInitialized(), false);
      for (const token of [usdc, land]) {
        assert.equal(await token.totalSupply(), 0n);
        assert.equal(await token.balanceOf(admin.address), 0n);
        assert.equal(await token.balanceOf(poolAddress), 0n);
        assert.equal(await token.supplyMinted(), false);
      }
    } finally {
      await connection.close();
    }
  });

  it("validates constructor addresses and restricts one-time pool binding", async () => {
    const { connection, ethers, admin, other, usdc, land, poolAddress } = await deployEmptyFixture(false);
    try {
      const zero = ethers.ZeroAddress;
      const usdcAddress = await usdc.getAddress();
      const landAddress = await land.getAddress();
      await assert.rejects(ethers.deployContract("MockUSDC", [zero]), /InvalidAdmin/);
      await assert.rejects(ethers.deployContract("LandToken", [zero]), /InvalidAdmin/);
      for (const args of [
        [zero, landAddress, admin.address],
        [usdcAddress, zero, admin.address],
        [usdcAddress, landAddress, zero],
        [usdcAddress, usdcAddress, admin.address],
      ]) {
        await assert.rejects(ethers.deployContract("LandPool", args), /InvalidAddresses/);
      }
      for (const token of [usdc, land]) {
        await assert.rejects(token.connect(other).setPool(poolAddress), /Unauthorized/);
        await assert.rejects(token.setPool(zero), /InvalidPool/);
        await assert.rejects(token.setPool(other.address), /InvalidPool/);
        await (await token.setPool(poolAddress)).wait();
        assert.equal(await token.pool(), poolAddress);
        await assert.rejects(token.setPool(poolAddress), /PoolAlreadySet/);
      }
    } finally {
      await connection.close();
    }
  });

  it("allows only the configured pool to mint each fixed supply once", async () => {
    const { connection, ethers, other, usdc, land, poolAddress } = await deployEmptyFixture();
    try {
      await ethers.provider.send("hardhat_setBalance", [poolAddress, "0xDE0B6B3A7640000"]);
      const poolSigner = await ethers.getImpersonatedSigner(poolAddress);
      for (const [token, supply] of [[usdc, 1_000_000_000n], [land, 100n]] as const) {
        await assert.rejects(token.mintInitialSupply(), /Unauthorized/);
        await assert.rejects(token.connect(other).mintInitialSupply(), /Unauthorized/);
        await (await token.connect(poolSigner).mintInitialSupply()).wait();
        assert.equal(await token.totalSupply(), supply);
        assert.equal(await token.balanceOf(poolAddress), supply);
        assert.equal(await token.supplyMinted(), true);
        await assert.rejects(token.connect(poolSigner).mintInitialSupply(), /SupplyAlreadyMinted/);
        assert.equal(await token.totalSupply(), supply);
      }
    } finally {
      await connection.close();
    }
  });

  it("lets only the admin initialize once and sends both supplies to the pool", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      await assert.rejects(pool.connect(other).initializeLiquidity(), /Unauthorized/);
      await (await pool.initializeLiquidity()).wait();
      assert.equal(await pool.liquidityInitialized(), true);
      assert.equal(await usdc.balanceOf(poolAddress), 1_000_000_000n);
      assert.equal(await land.balanceOf(poolAddress), 100n);
      assert.equal(await usdc.balanceOf(admin.address), 0n);
      assert.equal(await land.balanceOf(admin.address), 0n);
      await assert.rejects(pool.initializeLiquidity(), /LiquidityAlreadyInitialized/);
    } finally {
      await connection.close();
    }
  });

  it("rolls back both supplies and the initialization flag if either mint fails", async () => {
    const { connection, usdc, land, pool, poolAddress } = await deployEmptyFixture(false);
    try {
      for (const tokenToBind of [usdc, land]) {
        await assert.rejects(pool.initializeLiquidity(), /Unauthorized/);
        assert.equal(await pool.liquidityInitialized(), false);
        for (const token of [usdc, land]) {
          assert.equal(await token.totalSupply(), 0n);
          assert.equal(await token.balanceOf(poolAddress), 0n);
          assert.equal(await token.supplyMinted(), false);
        }
        await (await tokenToBind.setPool(poolAddress)).wait();
      }
      await (await pool.initializeLiquidity()).wait();
      assert.equal(await pool.liquidityInitialized(), true);
    } finally {
      await connection.close();
    }
  });

  it("requests 100 USDC from the pool without changing total supply", async () => {
    const fixture = await deployFundedFixture();
    const { connection, usdc, land } = fixture;
    try {
      assert.deepEqual(await balances(fixture), [100n * USDC, 0n, 900n * USDC, 100n]);
      assert.equal(await usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await land.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("transfers exact base units and allows repeat requests in either year", async () => {
    const fixture = await deployFundedFixture();
    const { connection, pool } = fixture;
    try {
      await (await pool.requestUsdc(1n)).wait();
      assert.deepEqual(await balances(fixture), [100n * USDC + 1n, 0n, 900n * USDC - 1n, 100n]);
      await (await pool.advanceFiveYears()).wait();
      await (await pool.requestUsdc(2n)).wait();
      assert.deepEqual(await balances(fixture), [100n * USDC + 3n, 0n, 900n * USDC - 3n, 100n]);
    } finally {
      await connection.close();
    }
  });

  it("rejects invalid or unauthorized USDC requests", async () => {
    const fixture = await deployEmptyFixture();
    const { connection, other, pool } = fixture;
    try {
      await assert.rejects(pool.requestUsdc(1n), /LiquidityNotInitialized/);
      await (await pool.initializeLiquidity()).wait();
      await assert.rejects(pool.requestUsdc(0n), /ZeroAmount/);
      await assert.rejects(pool.requestUsdc(1_000n * USDC + 1n), /InsufficientReserves/);
      await assert.rejects(pool.connect(other).requestUsdc(1n), /Unauthorized/);
      assert.deepEqual(await balances(fixture), [0n, 0n, 1_000n * USDC, 100n]);
    } finally {
      await connection.close();
    }
  });

  it("allows requesting the entire USDC reserve and rejects a later request", async () => {
    const fixture = await deployFundedFixture();
    const { connection, pool } = fixture;
    try {
      await (await pool.requestUsdc(900n * USDC)).wait();
      assert.deepEqual(await balances(fixture), [1_000n * USDC, 0n, 0n, 100n]);
      await assert.rejects(pool.requestUsdc(1n), /InsufficientReserves/);
      assert.deepEqual(await balances(fixture), [1_000n * USDC, 0n, 0n, 100n]);
    } finally {
      await connection.close();
    }
  });

  it("buys 20 LAND for 20 USDC and updates all four balances", async () => {
    const fixture = await deployFundedFixture();
    try {
      assert.equal(await fixture.pool.pricePerLand(), USDC);
      await buyTwenty(fixture);
      assert.deepEqual(await balances(fixture), [80n * USDC, 20n, 920n * USDC, 80n]);
    } finally {
      await fixture.connection.close();
    }
  });

  it("rejects zero trades and insufficient allowances, wallet balances, or reserves", async () => {
    const fixture = await deployFundedFixture();
    const { connection, other, usdc, land, pool, poolAddress } = fixture;
    try {
      await assert.rejects(pool.buy(0n), /ZeroAmount/);
      await assert.rejects(pool.buy(101n), /InsufficientReserves/);
      await assert.rejects(pool.buy(1n), /ERC20InsufficientAllowance/);
      await (await usdc.connect(other).approve(poolAddress, USDC)).wait();
      await assert.rejects(pool.connect(other).buy(1n), /ERC20InsufficientBalance/);

      await buyTwenty(fixture);
      await (await pool.advanceFiveYears()).wait();
      await assert.rejects(pool.sell(0n), /ZeroAmount/);
      await assert.rejects(pool.sell(1n), /ERC20InsufficientAllowance/);
      await (await land.approve(poolAddress, 21n)).wait();
      await assert.rejects(pool.sell(21n), /ERC20InsufficientBalance/);
      await (await pool.requestUsdc(920n * USDC - 5n * USDC + 1n)).wait();
      await assert.rejects(pool.sell(1n), /InsufficientReserves/);
    } finally {
      await connection.close();
    }
  });

  it("preserves wallet and pool balances after failed buys and sells", async () => {
    const fixture = await deployFundedFixture();
    const { connection, admin, usdc, land, pool, poolAddress } = fixture;
    try {
      await buyTwenty(fixture);
      await (await usdc.approve(poolAddress, 81n * USDC)).wait();
      const beforeBuy = await balances(fixture);
      await assert.rejects(pool.buy(81n), /InsufficientReserves/);
      assert.deepEqual(await balances(fixture), beforeBuy);
      assert.equal(await usdc.allowance(admin.address, poolAddress), 81n * USDC);

      await (await pool.advanceFiveYears()).wait();
      await (await land.approve(poolAddress, 21n)).wait();
      const beforeSell = await balances(fixture);
      await assert.rejects(pool.sell(21n), /ERC20InsufficientBalance/);
      assert.deepEqual(await balances(fixture), beforeSell);
      assert.equal(await land.allowance(admin.address, poolAddress), 21n);
    } finally {
      await connection.close();
    }
  });

  it("lets only the admin advance once, updating price without moving tokens", async () => {
    const fixture = await deployFundedFixture();
    const { connection, other, pool } = fixture;
    try {
      const before = await balances(fixture);
      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.pricePerLand(), USDC);
      await assert.rejects(pool.connect(other).advanceFiveYears(), /Unauthorized/);
      await (await pool.advanceFiveYears()).wait();
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), 5n * USDC);
      await assert.rejects(pool.advanceFiveYears(), /InvalidYear/);
      assert.deepEqual(await balances(fixture), before);
    } finally {
      await connection.close();
    }
  });

  it("rejects trades in the wrong year and trades or advancement before initialization", async () => {
    const { connection, pool } = await deployEmptyFixture();
    try {
      await assert.rejects(pool.buy(1n), /LiquidityNotInitialized/);
      await assert.rejects(pool.sell(1n), /LiquidityNotInitialized/);
      await assert.rejects(pool.advanceFiveYears(), /LiquidityNotInitialized/);
      await (await pool.initializeLiquidity()).wait();
      await assert.rejects(pool.sell(1n), /InvalidYear/);
      await (await pool.advanceFiveYears()).wait();
      await assert.rejects(pool.buy(1n), /InvalidYear/);
    } finally {
      await connection.close();
    }
  });

  it("sells 20 LAND for 100 USDC and matches the assignment's final balances", async () => {
    const fixture = await deployFundedFixture();
    const { connection, land, pool, poolAddress } = fixture;
    try {
      await buyTwenty(fixture);
      await (await pool.advanceFiveYears()).wait();
      await (await land.approve(poolAddress, 20n)).wait();
      await (await pool.sell(20n)).wait();
      assert.deepEqual(await balances(fixture), [180n * USDC, 0n, 820n * USDC, 100n]);
    } finally {
      await connection.close();
    }
  });
});
