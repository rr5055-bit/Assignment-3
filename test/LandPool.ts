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
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      assert.equal(await usdc.decimals(), 6n);
      assert.equal(await land.decimals(), 0n);
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await usdc.balanceOf(admin.address), 0n);
      assert.equal(await land.balanceOf(admin.address), 0n);
      assert.equal(await usdc.balanceOf(poolAddress), 0n);
      assert.equal(await land.balanceOf(poolAddress), 0n);
      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.liquidityInitialized(), false);
    } finally {
      await connection.close();
    }
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    const { connection, ethers, admin, other, usdc, land, poolAddress } = await deployEmptyFixture();
    try {
      const zero = ethers.ZeroAddress;
      const usdcAddress = await usdc.getAddress();
      const landAddress = await land.getAddress();

      // Constructor validation.
      await assert.rejects(ethers.deployContract("MockUSDC", [zero]));
      await assert.rejects(ethers.deployContract("LandToken", [zero]));
      await assert.rejects(ethers.deployContract("LandPool", [zero, landAddress, admin.address]));
      await assert.rejects(ethers.deployContract("LandPool", [usdcAddress, zero, admin.address]));
      await assert.rejects(ethers.deployContract("LandPool", [usdcAddress, landAddress, zero]));
      await assert.rejects(ethers.deployContract("LandPool", [usdcAddress, usdcAddress, admin.address]));

      // Binding a pool on fresh tokens: admin only, nonzero, once.
      for (const name of ["MockUSDC", "LandToken"]) {
        const token = await ethers.deployContract(name, [admin.address]);
        await token.waitForDeployment();
        await assert.rejects(token.connect(other).setPool(poolAddress));
        await assert.rejects(token.setPool(zero));
        await (await token.setPool(poolAddress)).wait();
        assert.equal(await token.pool(), poolAddress);
        await assert.rejects(token.setPool(other.address));
        assert.equal(await token.pool(), poolAddress);
      }
    } finally {
      await connection.close();
    }
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    const { connection, ethers, admin, other, usdc, land } = await deployEmptyFixture();
    try {
      // The admin and other callers are not the pool.
      await assert.rejects(usdc.mintInitialSupply());
      await assert.rejects(land.mintInitialSupply());
      await assert.rejects(usdc.connect(other).mintInitialSupply());
      await assert.rejects(land.connect(other).mintInitialSupply());
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);

      // Bind fresh tokens to a wallet so it can act as the configured pool.
      const usdc2 = await ethers.deployContract("MockUSDC", [admin.address]);
      const land2 = await ethers.deployContract("LandToken", [admin.address]);
      await (await usdc2.setPool(other.address)).wait();
      await (await land2.setPool(other.address)).wait();
      await (await usdc2.connect(other).mintInitialSupply()).wait();
      await (await land2.connect(other).mintInitialSupply()).wait();
      assert.equal(await usdc2.balanceOf(other.address), 1_000_000_000n);
      assert.equal(await land2.balanceOf(other.address), 100n);
      assert.equal(await usdc2.supplyMinted(), true);
      assert.equal(await land2.supplyMinted(), true);

      // A second mint fails and supply stays the same.
      await assert.rejects(usdc2.connect(other).mintInitialSupply());
      await assert.rejects(land2.connect(other).mintInitialSupply());
      assert.equal(await usdc2.totalSupply(), 1_000_000_000n);
      assert.equal(await land2.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      await assert.rejects(pool.connect(other).initializeLiquidity());
      assert.equal(await pool.liquidityInitialized(), false);

      await (await pool.initializeLiquidity()).wait();
      assert.equal(await pool.liquidityInitialized(), true);
      assert.equal(await usdc.balanceOf(poolAddress), 1_000_000_000n);
      assert.equal(await land.balanceOf(poolAddress), 100n);
      assert.equal(await usdc.balanceOf(admin.address), 0n);
      assert.equal(await land.balanceOf(admin.address), 0n);

      await assert.rejects(pool.initializeLiquidity());
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await land.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const { connection, ethers, admin, other } = await deployEmptyFixture();
    try {
      // First case: only USDC is bound to the pool. Second case: only LAND is.
      for (const usdcIsBound of [true, false]) {
        const usdc2 = await ethers.deployContract("MockUSDC", [admin.address]);
        const land2 = await ethers.deployContract("LandToken", [admin.address]);
        const pool2 = await ethers.deployContract("LandPool", [
          await usdc2.getAddress(),
          await land2.getAddress(),
          admin.address,
        ]);
        const pool2Address = await pool2.getAddress();
        await (await usdc2.setPool(usdcIsBound ? pool2Address : other.address)).wait();
        await (await land2.setPool(usdcIsBound ? other.address : pool2Address)).wait();

        await assert.rejects(pool2.initializeLiquidity());
        assert.equal(await pool2.liquidityInitialized(), false);
        assert.equal(await usdc2.totalSupply(), 0n);
        assert.equal(await land2.totalSupply(), 0n);
        assert.equal(await usdc2.supplyMinted(), false);
        assert.equal(await land2.supplyMinted(), false);
      }
    } finally {
      await connection.close();
    }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    // The funded fixture initializes the pool and requests 100 USDC.
    const { connection, admin, usdc, land, poolAddress } = await deployFundedFixture();
    try {
      assert.equal(await usdc.balanceOf(admin.address), 100_000_000n);
      assert.equal(await land.balanceOf(admin.address), 0n);
      assert.equal(await usdc.balanceOf(poolAddress), 900_000_000n);
      assert.equal(await land.balanceOf(poolAddress), 100n);
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await land.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    const { connection, admin, usdc, pool, poolAddress } = await deployEmptyFixture();
    try {
      await (await pool.initializeLiquidity()).wait();

      await (await pool.requestUsdc(1n)).wait();
      assert.equal(await usdc.balanceOf(admin.address), 1n);
      assert.equal(await usdc.balanceOf(poolAddress), 999_999_999n);

      await (await pool.requestUsdc(50_000_000n)).wait(); // repeat in Year 0
      assert.equal(await usdc.balanceOf(admin.address), 50_000_001n);
      assert.equal(await usdc.balanceOf(poolAddress), 949_999_999n);

      await (await pool.advanceFiveYears()).wait();
      await (await pool.requestUsdc(25_000_000n)).wait(); // repeat in Year 5
      assert.equal(await usdc.balanceOf(admin.address), 75_000_001n);
      assert.equal(await usdc.balanceOf(poolAddress), 924_999_999n);
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
    } finally {
      await connection.close();
    }
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    const { connection, admin, other, usdc, pool, poolAddress } = await deployEmptyFixture();
    try {
      await assert.rejects(pool.requestUsdc(1n)); // before initialization

      await (await pool.initializeLiquidity()).wait();
      await assert.rejects(pool.requestUsdc(0n));
      await assert.rejects(pool.requestUsdc(1_000_000_001n));
      await assert.rejects(pool.connect(other).requestUsdc(1_000_000n));

      assert.equal(await usdc.balanceOf(poolAddress), 1_000_000_000n);
      assert.equal(await usdc.balanceOf(admin.address), 0n);
      assert.equal(await usdc.balanceOf(other.address), 0n);
    } finally {
      await connection.close();
    }
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    const { connection, admin, usdc, pool, poolAddress } = await deployEmptyFixture();
    try {
      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(1_000_000_000n)).wait();
      assert.equal(await usdc.balanceOf(admin.address), 1_000_000_000n);
      assert.equal(await usdc.balanceOf(poolAddress), 0n);

      await assert.rejects(pool.requestUsdc(1n));
      assert.equal(await usdc.balanceOf(admin.address), 1_000_000_000n);
      assert.equal(await usdc.balanceOf(poolAddress), 0n);
    } finally {
      await connection.close();
    }
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      await (await pool.buy(20n)).wait();

      assert.equal(await usdc.balanceOf(admin.address), 80_000_000n);
      assert.equal(await land.balanceOf(admin.address), 20n);
      assert.equal(await usdc.balanceOf(poolAddress), 920_000_000n);
      assert.equal(await land.balanceOf(poolAddress), 80n);
    } finally {
      await connection.close();
    }
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    const { connection, other, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      // Buy side (Year 0).
      await assert.rejects(pool.buy(0n));
      await assert.rejects(pool.buy(1n)); // no approval
      await (await usdc.approve(poolAddress, 9_999_999n)).wait();
      await assert.rejects(pool.buy(10n)); // approval too small
      await (await usdc.connect(other).approve(poolAddress, 1_000_000n)).wait();
      await assert.rejects(pool.connect(other).buy(1n)); // wallet has no USDC
      await (await pool.requestUsdc(1_000_000n)).wait(); // wallet now has 101 USDC
      await (await usdc.approve(poolAddress, 101_000_000n)).wait();
      await assert.rejects(pool.buy(101n)); // pool only has 100 LAND

      // Sell side (Year 5), after buying 20 LAND.
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      await assert.rejects(pool.sell(0n));
      await assert.rejects(pool.sell(1n)); // no LAND approval
      await (await land.approve(poolAddress, 4n)).wait();
      await assert.rejects(pool.sell(5n)); // approval too small
      await (await land.connect(other).approve(poolAddress, 1n)).wait();
      await assert.rejects(pool.connect(other).sell(1n)); // wallet has no LAND
      await (await land.approve(poolAddress, 21n)).wait();
      await assert.rejects(pool.sell(21n)); // wallet only has 20 LAND

      // Drain the pool's USDC, then a valid sell has nothing to pay from.
      await (await pool.requestUsdc(await usdc.balanceOf(poolAddress))).wait();
      await (await land.approve(poolAddress, 1n)).wait();
      await assert.rejects(pool.sell(1n));
    } finally {
      await connection.close();
    }
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      const balances = async () => [
        await usdc.balanceOf(admin.address),
        await land.balanceOf(admin.address),
        await usdc.balanceOf(poolAddress),
        await land.balanceOf(poolAddress),
      ];

      // Failed buys (Year 0).
      const beforeBuys = await balances();
      await assert.rejects(pool.buy(0n));
      await assert.rejects(pool.buy(5n)); // no approval
      await assert.rejects(pool.buy(101n)); // more than the pool holds
      await assert.rejects(pool.sell(1n)); // wrong year
      assert.deepEqual(await balances(), beforeBuys);

      // Failed sells (Year 5).
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      const beforeSells = await balances();
      await assert.rejects(pool.sell(0n));
      await assert.rejects(pool.sell(5n)); // no LAND approval
      await (await land.approve(poolAddress, 25n)).wait();
      await assert.rejects(pool.sell(25n)); // only 20 LAND owned
      await assert.rejects(pool.buy(1n)); // wrong year
      assert.deepEqual(await balances(), beforeSells);
    } finally {
      await connection.close();
    }
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      assert.equal(await pool.pricePerLand(), 1_000_000n);

      await assert.rejects(pool.connect(other).advanceFiveYears());
      assert.equal(await pool.currentYear(), 0n);

      await (await pool.advanceFiveYears()).wait();
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), 5_000_000n);
      assert.equal(await usdc.balanceOf(admin.address), 100_000_000n);
      assert.equal(await land.balanceOf(admin.address), 0n);
      assert.equal(await usdc.balanceOf(poolAddress), 900_000_000n);
      assert.equal(await land.balanceOf(poolAddress), 100n);

      await assert.rejects(pool.advanceFiveYears());
      assert.equal(await pool.currentYear(), 5n);
    } finally {
      await connection.close();
    }
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    // Before initialization.
    const empty = await deployEmptyFixture();
    try {
      await assert.rejects(empty.pool.buy(1n));
      await assert.rejects(empty.pool.sell(1n));
      await assert.rejects(empty.pool.advanceFiveYears());
      assert.equal(await empty.pool.currentYear(), 0n);
    } finally {
      await empty.connection.close();
    }

    // After initialization.
    const { connection, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      await (await land.approve(poolAddress, 1n)).wait();
      await assert.rejects(pool.sell(1n)); // selling at Year 0

      await (await pool.advanceFiveYears()).wait();
      await (await usdc.approve(poolAddress, 10_000_000n)).wait();
      await assert.rejects(pool.buy(1n)); // buying at Year 5
    } finally {
      await connection.close();
    }
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();

      await (await land.approve(poolAddress, 20n)).wait();
      await (await pool.sell(20n)).wait();

      assert.equal(await usdc.balanceOf(admin.address), 180_000_000n);
      assert.equal(await land.balanceOf(admin.address), 0n);
      assert.equal(await usdc.balanceOf(poolAddress), 820_000_000n);
      assert.equal(await land.balanceOf(poolAddress), 100n);
    } finally {
      await connection.close();
    }
  });
});