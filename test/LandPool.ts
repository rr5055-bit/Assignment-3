import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

const USDC = 1_000_000n;
const INITIAL_USDC = 1_000n * USDC;
const INITIAL_LAND = 100n;
const PRICE_YEAR_0 = USDC;
const PRICE_YEAR_5 = 5n * USDC;

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

async function withEmpty(run: (fixture: Fixture) => Promise<void>) {
  const fixture = await deployEmptyFixture();
  try {
    await run(fixture);
  } finally {
    await fixture.connection.close();
  }
}

async function withFunded(run: (fixture: Fixture) => Promise<void>) {
  const fixture = await deployFundedFixture();
  try {
    await run(fixture);
  } finally {
    await fixture.connection.close();
  }
}

async function snapshot(fixture: Fixture, wallet = fixture.admin.address) {
  const { usdc, land, pool, poolAddress } = fixture;
  const [walletUsdc, walletLand, poolUsdc, poolLand, usdcSupply, landSupply, year, price, initialized] =
    await Promise.all([
      usdc.balanceOf(wallet),
      land.balanceOf(wallet),
      usdc.balanceOf(poolAddress),
      land.balanceOf(poolAddress),
      usdc.totalSupply(),
      land.totalSupply(),
      pool.currentYear(),
      pool.pricePerLand(),
      pool.liquidityInitialized(),
    ]);
  return { walletUsdc, walletLand, poolUsdc, poolLand, usdcSupply, landSupply, year, price, initialized };
}

async function signerAt(ethers: Fixture["ethers"], address: string) {
  await ethers.provider.send("hardhat_impersonateAccount", [address]);
  await ethers.provider.send("hardhat_setBalance", [address, "0x8AC7230489E80000"]);
  return ethers.getSigner(address);
}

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

describe("LandPool", { concurrency: false }, () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withEmpty(async (fixture) => {
      const { usdc, land, pool, admin, poolAddress } = fixture;
      const state = await snapshot(fixture);
      assert.deepEqual(state, {
        walletUsdc: 0n,
        walletLand: 0n,
        poolUsdc: 0n,
        poolLand: 0n,
        usdcSupply: 0n,
        landSupply: 0n,
        year: 0n,
        price: PRICE_YEAR_0,
        initialized: false,
      });
      assert.equal(await usdc.decimals(), 6n);
      assert.equal(await land.decimals(), 0n);
      assert.equal(await usdc.supplyMinted(), false);
      assert.equal(await land.supplyMinted(), false);
      assert.equal(await usdc.admin(), admin.address);
      assert.equal(await land.admin(), admin.address);
      assert.equal(await pool.admin(), admin.address);
      assert.equal(await usdc.pool(), poolAddress);
      assert.equal(await land.pool(), poolAddress);
      assert.equal(await pool.usdc(), await usdc.getAddress());
      assert.equal(await pool.land(), await land.getAddress());
      assert.equal(await usdc.balanceOf(fixture.other.address), 0n);
      assert.equal(await land.balanceOf(fixture.other.address), 0n);
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    await withEmpty(async (fixture) => {
      const { ethers, admin, other, usdc, land, poolAddress } = fixture;
      const usdcAddress = await usdc.getAddress();
      const landAddress = await land.getAddress();

      await assert.rejects(() => ethers.deployContract("MockUSDC", [ethers.ZeroAddress]));
      await assert.rejects(() => ethers.deployContract("LandToken", [ethers.ZeroAddress]));
      await assert.rejects(() => ethers.deployContract("LandPool", [ethers.ZeroAddress, landAddress, admin.address]));
      await assert.rejects(() => ethers.deployContract("LandPool", [usdcAddress, ethers.ZeroAddress, admin.address]));
      await assert.rejects(() => ethers.deployContract("LandPool", [usdcAddress, landAddress, ethers.ZeroAddress]));
      await assert.rejects(() => ethers.deployContract("LandPool", [usdcAddress, usdcAddress, admin.address]));
      await assert.rejects(() => ethers.deployContract("LandPool", [landAddress, landAddress, admin.address]));

      for (const tokenName of ["MockUSDC", "LandToken"] as const) {
        const token = await ethers.deployContract(tokenName, [admin.address]);
        await token.waitForDeployment();
        await assert.rejects(() => token.connect(other).setPool(poolAddress));
        await assert.rejects(() => token.setPool(ethers.ZeroAddress));
        assert.equal(await token.pool(), ethers.ZeroAddress);
        await (await token.setPool(poolAddress)).wait();
        assert.equal(await token.pool(), poolAddress);
        await assert.rejects(() => token.setPool(other.address));
        await assert.rejects(() => token.connect(other).setPool(other.address));
        assert.equal(await token.pool(), poolAddress);
      }

      await assert.rejects(() => usdc.setPool(other.address));
      await assert.rejects(() => land.setPool(other.address));
      await assert.rejects(() => usdc.connect(other).setPool(poolAddress));
      assert.equal(await usdc.pool(), poolAddress);
      assert.equal(await land.pool(), poolAddress);
    });
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withEmpty(async (fixture) => {
      const { ethers, usdc, land, admin, other, poolAddress } = fixture;
      await assert.rejects(() => usdc.mintInitialSupply());
      await assert.rejects(() => usdc.connect(other).mintInitialSupply());
      await assert.rejects(() => land.mintInitialSupply());
      await assert.rejects(() => land.connect(other).mintInitialSupply());
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);

      const poolSigner = await signerAt(ethers, poolAddress);
      await (await usdc.connect(poolSigner).mintInitialSupply()).wait();
      assert.equal(await usdc.supplyMinted(), true);
      assert.equal(await usdc.totalSupply(), INITIAL_USDC);
      assert.equal(await usdc.balanceOf(poolAddress), INITIAL_USDC);
      assert.equal(await usdc.balanceOf(admin.address), 0n);
      await assert.rejects(() => usdc.connect(poolSigner).mintInitialSupply());
      await assert.rejects(() => usdc.mintInitialSupply());
      assert.equal(await usdc.totalSupply(), INITIAL_USDC);
      assert.equal(await usdc.balanceOf(poolAddress), INITIAL_USDC);

      await (await land.connect(poolSigner).mintInitialSupply()).wait();
      assert.equal(await land.supplyMinted(), true);
      assert.equal(await land.totalSupply(), INITIAL_LAND);
      assert.equal(await land.balanceOf(poolAddress), INITIAL_LAND);
      assert.equal(await land.balanceOf(admin.address), 0n);
      await assert.rejects(() => land.connect(poolSigner).mintInitialSupply());
      await assert.rejects(() => land.connect(other).mintInitialSupply());
      assert.equal(await land.totalSupply(), INITIAL_LAND);
      assert.equal(await land.balanceOf(poolAddress), INITIAL_LAND);
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withEmpty(async (fixture) => {
      const { pool, admin, other, poolAddress } = fixture;
      await assert.rejects(() => pool.connect(other).initializeLiquidity());
      assert.equal(await pool.liquidityInitialized(), false);
      assert.equal((await snapshot(fixture)).usdcSupply, 0n);

      await (await pool.initializeLiquidity()).wait();
      const state = await snapshot(fixture);
      assert.deepEqual(state, {
        walletUsdc: 0n,
        walletLand: 0n,
        poolUsdc: INITIAL_USDC,
        poolLand: INITIAL_LAND,
        usdcSupply: INITIAL_USDC,
        landSupply: INITIAL_LAND,
        year: 0n,
        price: PRICE_YEAR_0,
        initialized: true,
      });
      assert.equal(await fixture.usdc.balanceOf(other.address), 0n);
      assert.equal(await fixture.land.balanceOf(other.address), 0n);
      assert.equal(await fixture.usdc.balanceOf(admin.address), 0n);

      await assert.rejects(() => pool.initializeLiquidity());
      await assert.rejects(() => pool.connect(other).initializeLiquidity());
      const after = await snapshot(fixture);
      assert.deepEqual(after, state);
      assert.equal(await fixture.usdc.balanceOf(poolAddress), INITIAL_USDC);
      assert.equal(await fixture.land.balanceOf(poolAddress), INITIAL_LAND);
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const connection = await network.connect();
    try {
      const { ethers } = connection;
      const [admin] = await ethers.getSigners();

      for (const failingToken of ["usdc", "land"] as const) {
        const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
        const land = await ethers.deployContract("LandToken", [admin.address]);
        await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);
        const pool = await ethers.deployContract("LandPool", [
          await usdc.getAddress(),
          await land.getAddress(),
          admin.address,
        ]);
        await pool.waitForDeployment();
        const poolAddress = await pool.getAddress();
        await (await usdc.setPool(failingToken === "usdc" ? admin.address : poolAddress)).wait();
        await (await land.setPool(failingToken === "land" ? admin.address : poolAddress)).wait();

        await assert.rejects(() => pool.initializeLiquidity());
        assert.equal(await pool.liquidityInitialized(), false);
        assert.equal(await pool.currentYear(), 0n);
        assert.equal(await usdc.supplyMinted(), false);
        assert.equal(await land.supplyMinted(), false);
        assert.equal(await usdc.totalSupply(), 0n);
        assert.equal(await land.totalSupply(), 0n);
        assert.equal(await usdc.balanceOf(poolAddress), 0n);
        assert.equal(await land.balanceOf(poolAddress), 0n);
        assert.equal(await usdc.balanceOf(admin.address), 0n);
        assert.equal(await land.balanceOf(admin.address), 0n);
      }
    } finally {
      await connection.close();
    }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFunded(async (fixture) => {
      const state = await snapshot(fixture);
      assert.deepEqual(state, {
        walletUsdc: 100n * USDC,
        walletLand: 0n,
        poolUsdc: 900n * USDC,
        poolLand: INITIAL_LAND,
        usdcSupply: INITIAL_USDC,
        landSupply: INITIAL_LAND,
        year: 0n,
        price: PRICE_YEAR_0,
        initialized: true,
      });
      assert.equal(await fixture.usdc.balanceOf(fixture.other.address), 0n);
      assert.equal(await fixture.land.balanceOf(fixture.other.address), 0n);
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withEmpty(async (fixture) => {
      const { pool } = fixture;
      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(1n)).wait();
      let state = await snapshot(fixture);
      assert.equal(state.walletUsdc, 1n);
      assert.equal(state.poolUsdc, INITIAL_USDC - 1n);
      assert.equal(state.walletLand, 0n);
      assert.equal(state.poolLand, INITIAL_LAND);
      assert.equal(state.usdcSupply, INITIAL_USDC);

      await (await pool.requestUsdc(4n)).wait();
      state = await snapshot(fixture);
      assert.equal(state.walletUsdc, 5n);
      assert.equal(state.poolUsdc, INITIAL_USDC - 5n);
      assert.equal(state.year, 0n);

      await (await pool.advanceFiveYears()).wait();
      await (await pool.requestUsdc(1n)).wait();
      state = await snapshot(fixture);
      assert.equal(state.walletUsdc, 6n);
      assert.equal(state.poolUsdc, INITIAL_USDC - 6n);
      assert.equal(state.walletLand, 0n);
      assert.equal(state.poolLand, INITIAL_LAND);
      assert.equal(state.usdcSupply, INITIAL_USDC);
      assert.equal(state.landSupply, INITIAL_LAND);
      assert.equal(state.year, 5n);
      assert.equal(state.price, PRICE_YEAR_5);
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withEmpty(async (fixture) => {
      const { pool, other } = fixture;
      await assert.rejects(() => pool.requestUsdc(1n));
      await assert.rejects(() => pool.connect(other).requestUsdc(1n));
      assert.equal((await snapshot(fixture)).initialized, false);

      await (await pool.initializeLiquidity()).wait();
      const ready = await snapshot(fixture);
      await assert.rejects(() => pool.requestUsdc(0n));
      await assert.rejects(() => pool.requestUsdc(INITIAL_USDC + 1n));
      await assert.rejects(() => pool.connect(other).requestUsdc(1n));
      assert.deepEqual(await snapshot(fixture), ready);
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withEmpty(async (fixture) => {
      const { pool } = fixture;
      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(INITIAL_USDC)).wait();
      const drained = await snapshot(fixture);
      assert.equal(drained.walletUsdc, INITIAL_USDC);
      assert.equal(drained.poolUsdc, 0n);
      assert.equal(drained.poolLand, INITIAL_LAND);
      assert.equal(drained.walletLand, 0n);
      assert.equal(drained.usdcSupply, INITIAL_USDC);

      await assert.rejects(() => pool.requestUsdc(1n));
      assert.deepEqual(await snapshot(fixture), drained);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFunded(async (fixture) => {
      const { usdc, land, pool, poolAddress } = fixture;
      const payment = 20n * PRICE_YEAR_0;
      await (await usdc.approve(poolAddress, payment)).wait();
      assert.equal(await usdc.allowance(fixture.admin.address, poolAddress), payment);
      await (await pool.buy(20n)).wait();

      const state = await snapshot(fixture);
      assert.equal(state.walletUsdc, 80n * USDC);
      assert.equal(state.walletLand, 20n);
      assert.equal(state.poolUsdc, 920n * USDC);
      assert.equal(state.poolLand, 80n);
      assert.equal(state.usdcSupply, INITIAL_USDC);
      assert.equal(state.landSupply, INITIAL_LAND);
      assert.equal(state.year, 0n);
      assert.equal(state.price, PRICE_YEAR_0);
      assert.equal(await usdc.allowance(fixture.admin.address, poolAddress), 0n);
      assert.equal(await land.balanceOf(fixture.other.address), 0n);
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    await withFunded(async (fixture) => {
      const { usdc, land, pool, poolAddress, admin, other } = fixture;
      await assert.rejects(() => pool.buy(0n));
      await assert.rejects(() => pool.sell(0n));
      await assert.rejects(() => pool.buy(20n));
      await (await usdc.approve(poolAddress, 20n * PRICE_YEAR_0 - 1n)).wait();
      await assert.rejects(() => pool.buy(20n));

      await (await usdc.approve(poolAddress, 150n * USDC)).wait();
      await (await pool.requestUsdc(50n * USDC)).wait();
      await assert.rejects(() => pool.buy(101n));

      const usdcBalance = await usdc.balanceOf(admin.address);
      await (await usdc.transfer(other.address, usdcBalance)).wait();
      await assert.rejects(() => pool.buy(1n));
      await (await usdc.connect(other).transfer(admin.address, usdcBalance)).wait();

      await (await usdc.approve(poolAddress, 20n * PRICE_YEAR_0)).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();

      await assert.rejects(() => pool.sell(0n));
      await assert.rejects(() => pool.sell(20n));
      await (await land.approve(poolAddress, 19n)).wait();
      await assert.rejects(() => pool.sell(20n));
      await assert.rejects(() => pool.sell(21n));

      await (await land.approve(poolAddress, 20n)).wait();
      const poolUsdc = await usdc.balanceOf(poolAddress);
      await (await pool.requestUsdc(poolUsdc - 100n * USDC + 1n)).wait();
      await assert.rejects(() => pool.sell(20n));
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFunded(async (fixture) => {
      const { usdc, land, pool, poolAddress, admin, other } = fixture;

      const beforeBuy = await snapshot(fixture);
      const otherBefore = await snapshot(fixture, other.address);
      await assert.rejects(() => pool.buy(0n));
      await assert.rejects(() => pool.buy(20n));
      await (await usdc.approve(poolAddress, 20n * USDC)).wait();
      await (await usdc.transfer(other.address, 100n * USDC)).wait();
      await assert.rejects(() => pool.buy(20n));
      await (await usdc.connect(other).transfer(admin.address, 100n * USDC)).wait();
      await assert.rejects(() => pool.buy(INITIAL_LAND + 1n));
      assert.deepEqual(await snapshot(fixture), beforeBuy);
      assert.deepEqual(await snapshot(fixture, other.address), otherBefore);

      await (await pool.buy(20n)).wait();
      const holdingLand = await snapshot(fixture);
      await assert.rejects(() => pool.sell(20n));
      await assert.rejects(() => pool.sell(0n));
      assert.deepEqual(await snapshot(fixture), holdingLand);

      await (await pool.advanceFiveYears()).wait();
      const atYearFive = await snapshot(fixture);
      await assert.rejects(() => pool.sell(0n));
      await assert.rejects(() => pool.sell(20n));
      await (await land.approve(poolAddress, 20n)).wait();
      const poolUsdc = await usdc.balanceOf(poolAddress);
      await (await pool.requestUsdc(poolUsdc - 100n * USDC + 1n)).wait();
      const shortReserves = await snapshot(fixture);
      await assert.rejects(() => pool.sell(20n));
      await assert.rejects(() => pool.sell(21n));
      assert.deepEqual(await snapshot(fixture), shortReserves);
      assert.equal(atYearFive.year, 5n);
      assert.equal(shortReserves.poolUsdc < 100n * USDC, true);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFunded(async (fixture) => {
      const { pool, other } = fixture;
      const before = await snapshot(fixture);
      await assert.rejects(() => pool.connect(other).advanceFiveYears());
      assert.deepEqual(await snapshot(fixture), before);

      await (await pool.advanceFiveYears()).wait();
      const after = await snapshot(fixture);
      assert.equal(after.year, 5n);
      assert.equal(after.price, PRICE_YEAR_5);
      assert.equal(after.walletUsdc, before.walletUsdc);
      assert.equal(after.walletLand, before.walletLand);
      assert.equal(after.poolUsdc, before.poolUsdc);
      assert.equal(after.poolLand, before.poolLand);
      assert.equal(after.usdcSupply, before.usdcSupply);
      assert.equal(after.landSupply, before.landSupply);
      assert.equal(after.initialized, true);

      await assert.rejects(() => pool.advanceFiveYears());
      await assert.rejects(() => pool.connect(other).advanceFiveYears());
      assert.deepEqual(await snapshot(fixture), after);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withEmpty(async (fixture) => {
      const { pool, usdc, land, poolAddress } = fixture;
      const uninitialized = await snapshot(fixture);
      await assert.rejects(() => pool.buy(1n));
      await assert.rejects(() => pool.sell(1n));
      await assert.rejects(() => pool.advanceFiveYears());
      await assert.rejects(() => pool.requestUsdc(1n));
      assert.deepEqual(await snapshot(fixture), uninitialized);

      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(100n * USDC)).wait();
      await (await usdc.approve(poolAddress, 20n * PRICE_YEAR_0)).wait();
      await (await land.approve(poolAddress, 20n)).wait();
      const funded = await snapshot(fixture);
      await assert.rejects(() => pool.sell(20n));
      assert.deepEqual(await snapshot(fixture), funded);

      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      await (await usdc.approve(poolAddress, 20n * PRICE_YEAR_5)).wait();
      await (await land.approve(poolAddress, 20n)).wait();
      const yearFive = await snapshot(fixture);
      assert.equal(yearFive.year, 5n);
      await assert.rejects(() => pool.buy(20n));
      await assert.rejects(() => pool.advanceFiveYears());
      assert.deepEqual(await snapshot(fixture), yearFive);
    });
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    await withFunded(async (fixture) => {
      const { usdc, land, pool, poolAddress } = fixture;
      await (await usdc.approve(poolAddress, 20n * PRICE_YEAR_0)).wait();
      await (await pool.buy(20n)).wait();
      const beforeAdvance = await snapshot(fixture);
      await (await pool.advanceFiveYears()).wait();
      const advanced = await snapshot(fixture);
      assert.equal(advanced.year, 5n);
      assert.equal(advanced.price, PRICE_YEAR_5);
      assert.equal(advanced.walletUsdc, beforeAdvance.walletUsdc);
      assert.equal(advanced.walletLand, beforeAdvance.walletLand);
      assert.equal(advanced.poolUsdc, beforeAdvance.poolUsdc);
      assert.equal(advanced.poolLand, beforeAdvance.poolLand);

      await (await land.approve(poolAddress, 20n)).wait();
      await (await pool.sell(20n)).wait();
      const sold = await snapshot(fixture);
      assert.equal(sold.walletUsdc, 180n * USDC);
      assert.equal(sold.walletLand, 0n);
      assert.equal(sold.poolUsdc, 820n * USDC);
      assert.equal(sold.poolLand, INITIAL_LAND);
      assert.equal(sold.usdcSupply, INITIAL_USDC);
      assert.equal(sold.landSupply, INITIAL_LAND);
      assert.equal(sold.year, 5n);
      assert.equal(sold.price, PRICE_YEAR_5);
      assert.equal(await land.allowance(fixture.admin.address, poolAddress), 0n);
    });
  });
});
