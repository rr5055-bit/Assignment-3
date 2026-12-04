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

describe("STUDENT TODOs - pending tests are NOT assignment completion", () => {
  // TODO(student): replace each it.todo with an async test and real assertions.
  // Use node:assert/strict; assert.rejects for reverts; use bigint balances.
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      for (const token of [usdc, land]) {
        assert.equal(await token.totalSupply(), 0n);
        assert.equal(await token.supplyMinted(), false);
        assert.equal(await token.admin(), admin.address);
        assert.equal(await token.pool(), poolAddress);
        for (const address of [admin.address, other.address, poolAddress]) {
          assert.equal(await token.balanceOf(address), 0n);
        }
        assert.equal(await token.allowance(admin.address, poolAddress), 0n);
      }
      assert.equal(await usdc.decimals(), 6n);
      assert.equal(await land.decimals(), 0n);
      assert.equal(await pool.admin(), admin.address);
      assert.equal(await pool.usdc(), await usdc.getAddress());
      assert.equal(await pool.land(), await land.getAddress());
      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.pricePerLand(), 1_000_000n);
      assert.equal(await pool.liquidityInitialized(), false);
    } finally {
      await connection.close();
    }
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    const { connection, ethers, admin, other, usdc, land, poolAddress } = await deployEmptyFixture();
    try {
      const usdcAddress = await usdc.getAddress();
      const landAddress = await land.getAddress();
      for (const name of ["MockUSDC", "LandToken"]) {
        await assert.rejects(ethers.deployContract(name, [ethers.ZeroAddress]), /Invalid admin/);
        const token = await ethers.deployContract(name, [admin.address]);
        await token.waitForDeployment();
        await assert.rejects(token.connect(other).getFunction("setPool")(poolAddress), /Admin only/);
        await assert.rejects(token.setPool(ethers.ZeroAddress), /Invalid pool/);
        await assert.rejects(token.setPool(other.address), /Invalid pool/);
        assert.equal(await token.pool(), ethers.ZeroAddress);
        await (await token.setPool(poolAddress)).wait();
        assert.equal(await token.pool(), poolAddress);
        for (const address of [poolAddress, usdcAddress, ethers.ZeroAddress]) {
          await assert.rejects(token.setPool(address), /Pool already set/);
          assert.equal(await token.pool(), poolAddress);
        }
        assert.equal(await token.totalSupply(), 0n);
        assert.equal(await token.supplyMinted(), false);
      }
      for (const addresses of [
        [ethers.ZeroAddress, landAddress, admin.address],
        [usdcAddress, ethers.ZeroAddress, admin.address],
        [usdcAddress, landAddress, ethers.ZeroAddress],
        [usdcAddress, usdcAddress, admin.address],
      ]) {
        await assert.rejects(ethers.deployContract("LandPool", addresses), /Invalid token|Invalid admin|Identical tokens/);
      }
    } finally {
      await connection.close();
    }
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    const { connection, ethers, admin, other, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      await ethers.provider.send("hardhat_setBalance", [poolAddress, "0xDE0B6B3A7640000"]);
      const poolSigner = await ethers.getImpersonatedSigner(poolAddress);
      for (const [token, supply] of [[usdc, 1_000_000_000n], [land, 100n]] as const) {
        for (const signer of [admin, other]) {
          await assert.rejects(token.connect(signer).getFunction("mintInitialSupply")(), /Pool only/);
        }
        assert.equal(await token.totalSupply(), 0n);
        assert.equal(await token.supplyMinted(), false);
        await (await token.connect(poolSigner).getFunction("mintInitialSupply")()).wait();
        assert.equal(await token.totalSupply(), supply);
        assert.equal(await token.balanceOf(poolAddress), supply);
        assert.equal(await token.supplyMinted(), true);
        await assert.rejects(token.connect(poolSigner).getFunction("mintInitialSupply")(), /Supply already minted/);
        assert.equal(await token.totalSupply(), supply);
        assert.equal(await token.balanceOf(poolAddress), supply);
        assert.equal(await token.balanceOf(admin.address), 0n);
        assert.equal(await token.balanceOf(other.address), 0n);
      }
      assert.equal(await pool.liquidityInitialized(), false);
    } finally {
      await connection.close();
    }
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      await assert.rejects(pool.connect(other).getFunction("initializeLiquidity")(), /Admin only/);
      assert.equal(await pool.liquidityInitialized(), false);
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      await (await pool.initializeLiquidity()).wait();
      assert.equal(await pool.liquidityInitialized(), true);
      assert.equal(await pool.currentYear(), 0n);
      await assert.rejects(pool.initializeLiquidity(), /Liquidity already initialized/);
      for (const [token, supply] of [[usdc, 1_000_000_000n], [land, 100n]] as const) {
        assert.equal(await token.totalSupply(), supply);
        assert.equal(await token.balanceOf(poolAddress), supply);
        assert.equal(await token.balanceOf(admin.address), 0n);
        assert.equal(await token.balanceOf(other.address), 0n);
        assert.equal(await token.supplyMinted(), true);
      }
    } finally {
      await connection.close();
    }
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const { connection, ethers, admin } = await deployEmptyFixture();
    try {
      for (const failingToken of [0, 1]) {
        const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
        const land = await ethers.deployContract("LandToken", [admin.address]);
        await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);
        const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
        await pool.waitForDeployment();
        const poolAddress = await pool.getAddress();
        const tokens = [usdc, land];
        await (await tokens[1 - failingToken].setPool(poolAddress)).wait();
        await assert.rejects(pool.initializeLiquidity(), /Pool only/);
        assert.equal(await pool.liquidityInitialized(), false);
        assert.equal(await pool.currentYear(), 0n);
        for (const token of tokens) {
          assert.equal(await token.totalSupply(), 0n);
          assert.equal(await token.supplyMinted(), false);
          assert.equal(await token.balanceOf(poolAddress), 0n);
          assert.equal(await token.balanceOf(admin.address), 0n);
        }
        await (await tokens[failingToken].setPool(poolAddress)).wait();
        await (await pool.initializeLiquidity()).wait();
        assert.equal(await pool.liquidityInitialized(), true);
        assert.equal(await usdc.totalSupply(), 1_000_000_000n);
        assert.equal(await land.totalSupply(), 100n);
        assert.equal(await usdc.balanceOf(poolAddress), 1_000_000_000n);
        assert.equal(await land.balanceOf(poolAddress), 100n);
      }
    } finally {
      await connection.close();
    }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    const { connection, admin, usdc, land, poolAddress } = await deployFundedFixture();
    try {
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [100_000_000n, 0n, 900_000_000n, 100n]);
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await land.totalSupply(), 100n);
      assert.equal(await usdc.allowance(admin.address, poolAddress), 0n);
    } finally {
      await connection.close();
    }
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      await (await pool.initializeLiquidity()).wait();
      let requested = 0n;
      for (const year of [0n, 5n]) {
        if (year === 5n) await (await pool.advanceFiveYears()).wait();
        for (const amount of [1n, 1_234_567n]) {
          await (await pool.requestUsdc(amount)).wait();
          requested += amount;
          assert.deepEqual(await Promise.all([
            usdc.balanceOf(admin.address), land.balanceOf(admin.address),
            usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
          ]), [requested, 0n, 1_000_000_000n - requested, 100n]);
          assert.equal(await usdc.totalSupply(), 1_000_000_000n);
          assert.equal(await land.totalSupply(), 100n);
          assert.equal(await pool.currentYear(), year);
        }
      }
    } finally {
      await connection.close();
    }
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      await assert.rejects(pool.requestUsdc(1n), /Liquidity not initialized/);
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await pool.liquidityInitialized(), false);
      await (await pool.initializeLiquidity()).wait();
      await assert.rejects(pool.connect(other).getFunction("requestUsdc")(1n), /Admin only/);
      for (const amount of [0n, 1_000_000_001n]) {
        await assert.rejects(pool.requestUsdc(amount), /Amount must be positive|Insufficient USDC reserves/);
        assert.deepEqual(await Promise.all([
          usdc.balanceOf(admin.address), land.balanceOf(admin.address),
          usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
        ]), [0n, 0n, 1_000_000_000n, 100n]);
      }
      assert.equal(await usdc.balanceOf(other.address), 0n);
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
    } finally {
      await connection.close();
    }
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      assert.equal(await usdc.balanceOf(poolAddress), 900_000_000n);
      await (await pool.requestUsdc(900_000_000n)).wait();
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [1_000_000_000n, 0n, 0n, 100n]);
      await assert.rejects(pool.requestUsdc(1n), /Insufficient USDC reserves/);
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [1_000_000_000n, 0n, 0n, 100n]);
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await land.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      assert.equal(await usdc.allowance(admin.address, poolAddress), 20_000_000n);
      await (await pool.buy(20n)).wait();
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [80_000_000n, 20n, 920_000_000n, 80n]);
      assert.equal(await usdc.allowance(admin.address, poolAddress), 0n);
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await land.totalSupply(), 100n);
      await (await usdc.transfer(other.address, 1_000_000n)).wait();
      await (await usdc.connect(other).getFunction("approve")(poolAddress, 1_000_000n)).wait();
      await (await pool.connect(other).getFunction("buy")(1n)).wait();
      assert.equal(await usdc.balanceOf(other.address), 0n);
      assert.equal(await land.balanceOf(other.address), 1n);
      assert.equal(await usdc.balanceOf(poolAddress), 921_000_000n);
      assert.equal(await land.balanceOf(poolAddress), 79n);
      assert.equal(await usdc.allowance(other.address, poolAddress), 0n);
    } finally {
      await connection.close();
    }
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      await assert.rejects(pool.buy(0n), /Amount must be positive/);
      await assert.rejects(pool.buy(20n), /Insufficient USDC allowance/);
      await (await usdc.approve(poolAddress, 19_999_999n)).wait();
      await assert.rejects(pool.buy(20n), /Insufficient USDC allowance/);
      await (await usdc.connect(other).getFunction("approve")(poolAddress, 1_000_000n)).wait();
      await assert.rejects(pool.connect(other).getFunction("buy")(1n), /Insufficient USDC balance/);
      await (await pool.requestUsdc(1_000_000n)).wait();
      await (await usdc.approve(poolAddress, 101_000_000n)).wait();
      await assert.rejects(pool.buy(101n), /Insufficient LAND reserves/);
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      await assert.rejects(pool.sell(0n), /Amount must be positive/);
      await assert.rejects(pool.sell(20n), /Insufficient LAND allowance/);
      await (await land.approve(poolAddress, 19n)).wait();
      await assert.rejects(pool.sell(20n), /Insufficient LAND allowance/);
      await (await land.connect(other).getFunction("approve")(poolAddress, 1n)).wait();
      await assert.rejects(pool.connect(other).getFunction("sell")(1n), /Insufficient LAND balance/);
      await (await land.approve(poolAddress, 21n)).wait();
      await assert.rejects(pool.sell(21n), /Insufficient LAND balance/);
      await (await land.approve(poolAddress, 20n)).wait();
      await (await pool.requestUsdc(await usdc.balanceOf(poolAddress))).wait();
      await assert.rejects(pool.sell(20n), /Insufficient USDC reserves/);
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [1_000_000_000n, 20n, 0n, 80n]);
      assert.equal(await land.allowance(admin.address, poolAddress), 20n);
    } finally {
      await connection.close();
    }
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      await (await usdc.approve(poolAddress, 19_000_000n)).wait();
      for (const amount of [0n, 20n, 101n]) {
        await assert.rejects(pool.buy(amount), /Amount must be positive|Insufficient USDC allowance|Insufficient LAND reserves/);
        assert.deepEqual(await Promise.all([
          usdc.balanceOf(admin.address), land.balanceOf(admin.address),
          usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
          usdc.balanceOf(other.address), land.balanceOf(other.address),
        ]), [100_000_000n, 0n, 900_000_000n, 100n, 0n, 0n]);
        assert.equal(await usdc.allowance(admin.address, poolAddress), 19_000_000n);
      }
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      await (await land.approve(poolAddress, 19n)).wait();
      for (const amount of [0n, 20n, 21n]) {
        await assert.rejects(pool.sell(amount), /Amount must be positive|Insufficient LAND allowance|Insufficient LAND balance/);
        assert.deepEqual(await Promise.all([
          usdc.balanceOf(admin.address), land.balanceOf(admin.address),
          usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
          usdc.balanceOf(other.address), land.balanceOf(other.address),
        ]), [80_000_000n, 20n, 920_000_000n, 80n, 0n, 0n]);
        assert.equal(await land.allowance(admin.address, poolAddress), 19n);
        assert.equal(await usdc.allowance(admin.address, poolAddress), 0n);
      }
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await land.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    const { connection, admin, other, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      await (await pool.buy(20n)).wait();
      await assert.rejects(pool.connect(other).getFunction("advanceFiveYears")(), /Admin only/);
      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.pricePerLand(), 1_000_000n);
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [80_000_000n, 20n, 920_000_000n, 80n]);
      await (await pool.advanceFiveYears()).wait();
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), 5_000_000n);
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [80_000_000n, 20n, 920_000_000n, 80n]);
      await assert.rejects(pool.advanceFiveYears(), /Year 0 only/);
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), 5_000_000n);
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [80_000_000n, 20n, 920_000_000n, 80n]);
    } finally {
      await connection.close();
    }
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployEmptyFixture();
    try {
      await assert.rejects(pool.buy(1n), /Liquidity not initialized/);
      await assert.rejects(pool.sell(1n), /Liquidity not initialized/);
      await assert.rejects(pool.advanceFiveYears(), /Liquidity not initialized/);
      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.liquidityInitialized(), false);
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(100_000_000n)).wait();
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      await (await pool.buy(20n)).wait();
      await (await land.approve(poolAddress, 20n)).wait();
      await assert.rejects(pool.sell(20n), /Year 5 only/);
      assert.equal(await land.allowance(admin.address, poolAddress), 20n);
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [80_000_000n, 20n, 920_000_000n, 80n]);
      await (await pool.advanceFiveYears()).wait();
      await (await usdc.approve(poolAddress, 5_000_000n)).wait();
      await assert.rejects(pool.buy(1n), /Year 0 only/);
      assert.equal(await usdc.allowance(admin.address, poolAddress), 5_000_000n);
      assert.equal(await pool.currentYear(), 5n);
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [80_000_000n, 20n, 920_000_000n, 80n]);
    } finally {
      await connection.close();
    }
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    const { connection, admin, usdc, land, pool, poolAddress } = await deployFundedFixture();
    try {
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [100_000_000n, 0n, 900_000_000n, 100n]);
      await (await usdc.approve(poolAddress, 20_000_000n)).wait();
      await (await pool.buy(20n)).wait();
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [80_000_000n, 20n, 920_000_000n, 80n]);
      await (await pool.advanceFiveYears()).wait();
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [80_000_000n, 20n, 920_000_000n, 80n]);
      await (await land.approve(poolAddress, 20n)).wait();
      assert.equal(await land.allowance(admin.address, poolAddress), 20n);
      await (await pool.sell(20n)).wait();
      assert.deepEqual(await Promise.all([
        usdc.balanceOf(admin.address), land.balanceOf(admin.address),
        usdc.balanceOf(poolAddress), land.balanceOf(poolAddress),
      ]), [180_000_000n, 0n, 820_000_000n, 100n]);
      assert.equal(await land.allowance(admin.address, poolAddress), 0n);
      assert.equal(await usdc.allowance(admin.address, poolAddress), 0n);
      assert.equal(await usdc.totalSupply(), 1_000_000_000n);
      assert.equal(await land.totalSupply(), 100n);
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), 5_000_000n);
    } finally {
      await connection.close();
    }
  });
});
