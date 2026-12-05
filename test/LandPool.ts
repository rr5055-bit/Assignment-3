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

describe("STUDENT TODOs - pending tests are NOT assignment completion", () => {
  // TODO(student): replace each it.todo with an async test and real assertions.
  // Use node:assert/strict; assert.rejects for reverts; use bigint balances.

  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    const f = await deployEmptyFixture();
    try {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.usdc.balanceOf(f.admin.address), 0n);
      assert.equal(await f.land.balanceOf(f.admin.address), 0n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 0n);
      assert.equal(await f.land.balanceOf(f.poolAddress), 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.pool.pricePerLand(), 1_000_000n);
    } finally {
      await f.connection.close();
    }
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    const f = await deployEmptyFixture();
    try {
      const zero = f.ethers.ZeroAddress;
      const usdcAddress = await f.usdc.getAddress();
      const landAddress = await f.land.getAddress();

      await assert.rejects(f.ethers.deployContract("MockUSDC", [zero]));
      await assert.rejects(f.ethers.deployContract("LandToken", [zero]));
      await assert.rejects(f.ethers.deployContract("LandPool", [zero, landAddress, f.admin.address]));
      await assert.rejects(f.ethers.deployContract("LandPool", [usdcAddress, zero, f.admin.address]));
      await assert.rejects(f.ethers.deployContract("LandPool", [usdcAddress, landAddress, zero]));
      await assert.rejects(f.ethers.deployContract("LandPool", [usdcAddress, usdcAddress, f.admin.address]));

      const newUsdc = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
      const newLand = await f.ethers.deployContract("LandToken", [f.admin.address]);
      await Promise.all([newUsdc.waitForDeployment(), newLand.waitForDeployment()]);

      await assert.rejects(newUsdc.connect(f.other).setPool(f.poolAddress));
      await assert.rejects(newLand.connect(f.other).setPool(f.poolAddress));
      await assert.rejects(newUsdc.setPool(zero));
      await assert.rejects(newLand.setPool(zero));

      await (await newUsdc.setPool(f.poolAddress)).wait();
      await (await newLand.setPool(f.poolAddress)).wait();

      assert.equal(await newUsdc.pool(), f.poolAddress);
      assert.equal(await newLand.pool(), f.poolAddress);

      await assert.rejects(newUsdc.setPool(f.poolAddress));
      await assert.rejects(newLand.setPool(f.poolAddress));
      await assert.rejects(f.usdc.setPool(f.poolAddress));
      await assert.rejects(f.land.setPool(f.poolAddress));
    } finally {
      await f.connection.close();
    }
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    const f = await deployEmptyFixture();
    try {
      await assert.rejects(f.usdc.mintInitialSupply());
      await assert.rejects(f.land.mintInitialSupply());
      await assert.rejects(f.usdc.connect(f.other).mintInitialSupply());
      await assert.rejects(f.land.connect(f.other).mintInitialSupply());

      await (await f.pool.initializeLiquidity()).wait();

      assert.equal(await f.usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await f.land.totalSupply(), 100n);
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);

      await assert.rejects(f.usdc.mintInitialSupply());
      await assert.rejects(f.land.mintInitialSupply());
      await assert.rejects(f.pool.initializeLiquidity());
    } finally {
      await f.connection.close();
    }
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    const f = await deployEmptyFixture();
    try {
      await assert.rejects(f.pool.connect(f.other).initializeLiquidity());

      await (await f.pool.initializeLiquidity()).wait();

      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 1_000_000_000n);
      assert.equal(await f.land.balanceOf(f.poolAddress), 100n);
      assert.equal(await f.usdc.balanceOf(f.admin.address), 0n);
      assert.equal(await f.land.balanceOf(f.admin.address), 0n);

      await assert.rejects(f.pool.initializeLiquidity());
    } finally {
      await f.connection.close();
    }
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const connection = await network.connect();
    try {
      const { ethers } = connection;
      const [admin] = await ethers.getSigners();

      const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
      const land = await ethers.deployContract("LandToken", [admin.address]);
      await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);

      const pool = await ethers.deployContract("LandPool", [
        await usdc.getAddress(),
        await land.getAddress(),
        admin.address
      ]);
      await pool.waitForDeployment();

      const poolAddress = await pool.getAddress();
      await (await usdc.setPool(poolAddress)).wait();

      await assert.rejects(pool.initializeLiquidity());

      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await usdc.supplyMinted(), false);
      assert.equal(await land.supplyMinted(), false);
      assert.equal(await pool.liquidityInitialized(), false);

      await (await land.setPool(poolAddress)).wait();
      await (await pool.initializeLiquidity()).wait();

      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await land.totalSupply(), 100n);
      assert.equal(await pool.liquidityInitialized(), true);
    } finally {
      await connection.close();
    }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    const f = await deployFundedFixture();
    try {
      assert.equal(await f.usdc.balanceOf(f.admin.address), 100_000_000n);
      assert.equal(await f.land.balanceOf(f.admin.address), 0n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 900_000_000n);
      assert.equal(await f.land.balanceOf(f.poolAddress), 100n);
      assert.equal(await f.usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await f.land.totalSupply(), 100n);
    } finally {
      await f.connection.close();
    }
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    const f = await deployFundedFixture();
    try {
      await (await f.pool.requestUsdc(1n)).wait();

      assert.equal(await f.usdc.balanceOf(f.admin.address), 100_000_001n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 899_999_999n);

      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(2_000_000n)).wait();

      assert.equal(await f.usdc.balanceOf(f.admin.address), 102_000_001n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 897_999_999n);
      assert.equal(await f.usdc.totalSupply(), 1_000_000_000n);
    } finally {
      await f.connection.close();
    }
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    const f = await deployEmptyFixture();
    try {
      await assert.rejects(f.pool.requestUsdc(1n));
      await (await f.pool.initializeLiquidity()).wait();

      await assert.rejects(f.pool.requestUsdc(0n));
      await assert.rejects(f.pool.requestUsdc(1_000_000_001n));
      await assert.rejects(f.pool.connect(f.other).requestUsdc(1n));

      assert.equal(await f.usdc.balanceOf(f.poolAddress), 1_000_000_000n);
      assert.equal(await f.usdc.balanceOf(f.admin.address), 0n);
    } finally {
      await f.connection.close();
    }
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    const f = await deployEmptyFixture();
    try {
      await (await f.pool.initializeLiquidity()).wait();
      await (await f.pool.requestUsdc(1_000_000_000n)).wait();

      assert.equal(await f.usdc.balanceOf(f.admin.address), 1_000_000_000n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 0n);

      await assert.rejects(f.pool.requestUsdc(1n));

      assert.equal(await f.usdc.balanceOf(f.admin.address), 1_000_000_000n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 0n);
      assert.equal(await f.usdc.totalSupply(), 1_000_000_000n);
    } finally {
      await f.connection.close();
    }
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    const f = await deployFundedFixture();
    try {
      await (await f.usdc.approve(f.poolAddress, 20_000_000n)).wait();
      await (await f.pool.buy(20n)).wait();

      assert.equal(await f.usdc.balanceOf(f.admin.address), 80_000_000n);
      assert.equal(await f.land.balanceOf(f.admin.address), 20n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 920_000_000n);
      assert.equal(await f.land.balanceOf(f.poolAddress), 80n);
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
    } finally {
      await f.connection.close();
    }
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    const f = await deployFundedFixture();
    try {
      await assert.rejects(f.pool.buy(0n));
      await assert.rejects(f.pool.buy(20n));

      await (await f.usdc.approve(f.poolAddress, 10_000_000n)).wait();
      await assert.rejects(f.pool.buy(20n));

      await (await f.usdc.transfer(f.other.address, 95_000_000n)).wait();
      await (await f.usdc.approve(f.poolAddress, 20_000_000n)).wait();
      await assert.rejects(f.pool.buy(20n));

      await assert.rejects(f.pool.buy(101n));

      await (await f.pool.advanceFiveYears()).wait();
      await assert.rejects(f.pool.sell(0n));
      await assert.rejects(f.pool.sell(1n));
    } finally {
      await f.connection.close();
    }
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    const f = await deployFundedFixture();
    try {
      const balances = async () => [
        await f.usdc.balanceOf(f.admin.address),
        await f.land.balanceOf(f.admin.address),
        await f.usdc.balanceOf(f.poolAddress),
        await f.land.balanceOf(f.poolAddress)
      ];

      const beforeBuy = await balances();
      await assert.rejects(f.pool.buy(20n));
      assert.deepEqual(await balances(), beforeBuy);

      await (await f.usdc.approve(f.poolAddress, 20_000_000n)).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.pool.advanceFiveYears()).wait();

      const beforeSell = await balances();
      await assert.rejects(f.pool.sell(20n));
      assert.deepEqual(await balances(), beforeSell);

      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.requestUsdc(920_000_000n)).wait();

      const beforeFailedSale = await balances();
      await assert.rejects(f.pool.sell(20n));
      assert.deepEqual(await balances(), beforeFailedSale);
    } finally {
      await f.connection.close();
    }
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    const f = await deployFundedFixture();
    try {
      const before = [
        await f.usdc.balanceOf(f.admin.address),
        await f.land.balanceOf(f.admin.address),
        await f.usdc.balanceOf(f.poolAddress),
        await f.land.balanceOf(f.poolAddress)
      ];

      await assert.rejects(f.pool.connect(f.other).advanceFiveYears());
      await (await f.pool.advanceFiveYears()).wait();

      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5_000_000n);
      await assert.rejects(f.pool.advanceFiveYears());

      const after = [
        await f.usdc.balanceOf(f.admin.address),
        await f.land.balanceOf(f.admin.address),
        await f.usdc.balanceOf(f.poolAddress),
        await f.land.balanceOf(f.poolAddress)
      ];

      assert.deepEqual(after, before);
    } finally {
      await f.connection.close();
    }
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
      await assert.rejects(f.pool.initializeLiquidity());

      assert.equal(await f.pool.currentYear(), 5n);
    } finally {
      await f.connection.close();
    }
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    const f = await deployFundedFixture();
    try {
      await (await f.usdc.approve(f.poolAddress, 20_000_000n)).wait();
      await (await f.pool.buy(20n)).wait();

      await (await f.pool.advanceFiveYears()).wait();

      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5_000_000n);

      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.sell(20n)).wait();

      assert.equal(await f.usdc.balanceOf(f.admin.address), 180_000_000n);
      assert.equal(await f.land.balanceOf(f.admin.address), 0n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 820_000_000n);
      assert.equal(await f.land.balanceOf(f.poolAddress), 100n);
      assert.equal(await f.usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await f.land.totalSupply(), 100n);
      assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
    } finally {
      await f.connection.close();
    }
  });
});
