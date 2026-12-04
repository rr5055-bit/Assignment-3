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


const USDC = 10n ** 6n;
const ZERO = "0x0000000000000000000000000000000000000000";

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

async function withFixture(make: () => Promise<Fixture>, fn: (f: Fixture) => Promise<void>) {
  const f = await make();
  try {
    await fn(f);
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

describe("LAND exchange", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.deepEqual(await balances(f, f.admin.address), { walletUsdc: 0n, walletLand: 0n, poolUsdc: 0n, poolLand: 0n });
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), 1n * USDC);
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const a = await f.usdc.getAddress();
      const l = await f.land.getAddress();
      await assert.rejects(f.ethers.deployContract("MockUSDC", [ZERO]), /ZeroAddress/);
      await assert.rejects(f.ethers.deployContract("LandToken", [ZERO]), /ZeroAddress/);
      await assert.rejects(f.ethers.deployContract("LandPool", [ZERO, l, f.admin.address]), /ZeroAddress/);
      await assert.rejects(f.ethers.deployContract("LandPool", [a, ZERO, f.admin.address]), /ZeroAddress/);
      await assert.rejects(f.ethers.deployContract("LandPool", [a, l, ZERO]), /ZeroAddress/);
      await assert.rejects(f.ethers.deployContract("LandPool", [a, a, f.admin.address]), /IdenticalTokens/);

      // The fixture already bound the pool once; check binding rules on fresh tokens.
      assert.equal(await f.usdc.pool(), f.poolAddress);
      assert.equal(await f.land.pool(), f.poolAddress);
      await assert.rejects(f.usdc.setPool(f.other.address), /PoolAlreadySet/);
      await assert.rejects(f.land.setPool(f.other.address), /PoolAlreadySet/);

      const fresh = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
      await assert.rejects(fresh.connect(f.other).setPool(f.other.address), /NotAdmin/);
      await assert.rejects(fresh.setPool(ZERO), /ZeroAddress/);
      assert.equal(await fresh.pool(), ZERO);
    });
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.usdc.mintInitialSupply(), /NotPool/);
      await assert.rejects(f.land.mintInitialSupply(), /NotPool/);
      await assert.rejects(f.usdc.connect(f.other).mintInitialSupply(), /NotPool/);
      // A token with no pool configured cannot be minted by anyone.
      const fresh = await f.ethers.deployContract("LandToken", [f.admin.address]);
      await assert.rejects(fresh.mintInitialSupply(), /NotPool/);
      assert.equal(await f.usdc.totalSupply(), 0n);

      // Once initialized, the supplies are fixed. Impersonate-free check: pool has no re-mint path.
      await (await f.pool.initializeLiquidity()).wait();
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);
      await assert.rejects(f.usdc.mintInitialSupply(), /NotPool/);
      await assert.rejects(f.pool.initializeLiquidity(), /AlreadyInitialized/);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.pool.connect(f.other).initializeLiquidity(), /NotAdmin/);
      assert.equal(await f.pool.liquidityInitialized(), false);
      await (await f.pool.initializeLiquidity()).wait();
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 0n, walletLand: 0n, poolUsdc: 1_000n * USDC, poolLand: 100n,
      });
      await assert.rejects(f.pool.initializeLiquidity(), /AlreadyInitialized/);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      // Pool wired to a LAND token that never had setPool called: USDC mints, then LAND mint reverts.
      const badLand = await f.ethers.deployContract("LandToken", [f.admin.address]);
      const pool2 = await f.ethers.deployContract("LandPool", [
        await f.usdc.getAddress(), await badLand.getAddress(), f.admin.address,
      ]);
      const freshUsdc = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
      const pool3 = await f.ethers.deployContract("LandPool", [
        await freshUsdc.getAddress(), await badLand.getAddress(), f.admin.address,
      ]);
      await (await freshUsdc.setPool(await pool3.getAddress())).wait();
      await assert.rejects(pool3.initializeLiquidity(), /NotPool/);
      assert.equal(await pool3.liquidityInitialized(), false);
      assert.equal(await freshUsdc.totalSupply(), 0n);
      assert.equal(await freshUsdc.supplyMinted(), false);
      assert.equal(await badLand.totalSupply(), 0n);

      // USDC leg failing (USDC not bound to this pool) also leaves everything untouched.
      await assert.rejects(pool2.initializeLiquidity(), /NotPool/);
      assert.equal(await pool2.liquidityInitialized(), false);
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await badLand.supplyMinted(), false);
    });
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 100n * USDC, walletLand: 0n, poolUsdc: 900n * USDC, poolLand: 100n,
      });
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.pool.requestUsdc(1n)).wait();
      let b = await balances(f, f.admin.address);
      assert.equal(b.walletUsdc, 100n * USDC + 1n);
      assert.equal(b.poolUsdc, 900n * USDC - 1n);
      await (await f.pool.requestUsdc(5n * USDC)).wait();
      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(2n * USDC)).wait();
      b = await balances(f, f.admin.address);
      assert.equal(b.walletUsdc, 107n * USDC + 1n);
      assert.equal(b.poolUsdc, 893n * USDC - 1n);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.pool.requestUsdc(USDC), /NotInitialized/);
      await (await f.pool.initializeLiquidity()).wait();
      await assert.rejects(f.pool.requestUsdc(0n), /ZeroAmount/);
      await assert.rejects(f.pool.requestUsdc(1_000n * USDC + 1n), /InsufficientPoolUsdc/);
      await assert.rejects(f.pool.connect(f.other).requestUsdc(USDC), /NotAdmin/);
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 0n, walletLand: 0n, poolUsdc: 1_000n * USDC, poolLand: 100n,
      });
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.pool.requestUsdc(900n * USDC)).wait();
      const before = await balances(f, f.admin.address);
      assert.equal(before.poolUsdc, 0n);
      assert.equal(before.walletUsdc, 1_000n * USDC);
      await assert.rejects(f.pool.requestUsdc(1n), /InsufficientPoolUsdc/);
      assert.deepEqual(await balances(f, f.admin.address), before);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      assert.equal(await f.pool.pricePerLand(), USDC);
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 80n * USDC, walletLand: 20n, poolUsdc: 920n * USDC, poolLand: 80n,
      });
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await assert.rejects(f.pool.buy(0n), /ZeroAmount/);
      // No allowance
      await assert.rejects(f.pool.buy(1n));
      // Allowance too small
      await (await f.usdc.approve(f.poolAddress, 10n * USDC)).wait();
      await assert.rejects(f.pool.buy(11n));
      // Pool LAND reserve too small (pool holds 100 LAND)
      await (await f.usdc.approve(f.poolAddress, 1_000n * USDC)).wait();
      await assert.rejects(f.pool.buy(101n), /InsufficientPoolLand/);
      // Wallet USDC balance too small (wallet holds 100 USDC, 100 LAND costs 100 USDC, so move 1 away)
      await (await f.usdc.transfer(f.other.address, 1n)).wait();
      await assert.rejects(f.pool.buy(100n), /ERC20InsufficientBalance/);
      await (await f.usdc.connect(f.other).transfer(f.admin.address, 1n)).wait();
      // Selling zero at Year 5
      await (await f.pool.advanceFiveYears()).wait();
      await assert.rejects(f.pool.sell(0n), /ZeroAmount/);
      // Selling with no LAND / no allowance
      await assert.rejects(f.pool.sell(1n));
      // Pool lacks USDC: drain reserves, then even a valid-looking sell fails.
      await (await f.pool.requestUsdc(900n * USDC)).wait();
      await assert.rejects(f.pool.sell(1n), /InsufficientPoolUsdc/);
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const before = await balances(f, f.admin.address);
      await assert.rejects(f.pool.buy(5n)); // no allowance
      await assert.rejects(f.pool.buy(0n));
      await assert.rejects(f.pool.sell(5n)); // wrong year
      assert.deepEqual(await balances(f, f.admin.address), before);
      await (await f.pool.advanceFiveYears()).wait();
      await assert.rejects(f.pool.sell(5n)); // no LAND / allowance
      await assert.rejects(f.pool.buy(5n)); // wrong year
      assert.deepEqual(await balances(f, f.admin.address), before);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const before = await balances(f, f.admin.address);
      await assert.rejects(f.pool.connect(f.other).advanceFiveYears(), /NotAdmin/);
      assert.equal(await f.pool.currentYear(), 0n);
      await (await f.pool.advanceFiveYears()).wait();
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
      assert.deepEqual(await balances(f, f.admin.address), before);
      await assert.rejects(f.pool.advanceFiveYears(), /WrongYear/);
      assert.equal(await f.pool.currentYear(), 5n);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.pool.buy(1n), /NotInitialized/);
      await assert.rejects(f.pool.sell(1n), /NotInitialized/);
      await assert.rejects(f.pool.advanceFiveYears(), /NotInitialized/);
      assert.equal(await f.pool.currentYear(), 0n);
    });
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.usdc.approve(f.poolAddress, 100n * USDC)).wait();
      await assert.rejects(f.pool.sell(1n), /WrongYear/);
      await (await f.pool.advanceFiveYears()).wait();
      await assert.rejects(f.pool.buy(1n), /WrongYear/);
    });
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.pool.advanceFiveYears()).wait();
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 80n * USDC, walletLand: 20n, poolUsdc: 920n * USDC, poolLand: 80n,
      });
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.sell(20n)).wait();
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 180n * USDC, walletLand: 0n, poolUsdc: 820n * USDC, poolLand: 100n,
      });
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });
});