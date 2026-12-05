import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

const USDC_SUPPLY = 1_000n * 10n ** 6n;
const LAND_SUPPLY = 100n;
const PRICE_YEAR_0 = 1n * 10n ** 6n;
const PRICE_YEAR_5 = 5n * 10n ** 6n;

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

async function withEmpty(run) {
  const fixture = await deployEmptyFixture();
  try {
    await run(fixture);
  } finally {
    await fixture.connection.close();
  }
}

async function withFunded(run) {
  const fixture = await deployFundedFixture();
  try {
    await run(fixture);
  } finally {
    await fixture.connection.close();
  }
}

async function expectRevert(action) {
  await assert.rejects(async () => {
    const result = await action();
    if (result && typeof result === "object" && "wait" in result && typeof result.wait === "function") {
      await result.wait();
    }
  });
}

async function snapshot(fixture, account = fixture.admin) {
  const { usdc, land, poolAddress } = fixture;
  return {
    walletUsdc: await usdc.balanceOf(account),
    walletLand: await land.balanceOf(account),
    poolUsdc: await usdc.balanceOf(poolAddress),
    poolLand: await land.balanceOf(poolAddress),
    usdcSupply: await usdc.totalSupply(),
    landSupply: await land.totalSupply(),
  };
}

describe("LAND pool simulation", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withEmpty(async (fixture) => {
      const { usdc, land, pool, poolAddress, admin, other } = fixture;
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await usdc.supplyMinted(), false);
      assert.equal(await land.supplyMinted(), false);
      for (const account of [admin.address, other.address, poolAddress]) {
        assert.equal(await usdc.balanceOf(account), 0n);
        assert.equal(await land.balanceOf(account), 0n);
      }
      assert.equal(await usdc.decimals(), 6n);
      assert.equal(await land.decimals(), 0n);
      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.pricePerLand(), PRICE_YEAR_0);
      assert.equal(await pool.liquidityInitialized(), false);
      assert.equal(await usdc.admin(), admin.address);
      assert.equal(await land.admin(), admin.address);
      assert.equal(await pool.admin(), admin.address);
      assert.equal(await usdc.pool(), poolAddress);
      assert.equal(await land.pool(), poolAddress);
      assert.equal(await pool.usdc(), await usdc.getAddress());
      assert.equal(await pool.land(), await land.getAddress());
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    await withEmpty(async (fixture) => {
      const { ethers, usdc, land, poolAddress, admin, other } = fixture;

      await expectRevert(() => ethers.deployContract("MockUSDC", [ethers.ZeroAddress]));
      await expectRevert(() => ethers.deployContract("LandToken", [ethers.ZeroAddress]));
      const usdcAddress = await usdc.getAddress();
      const landAddress = await land.getAddress();
      await expectRevert(() => ethers.deployContract("LandPool", [ethers.ZeroAddress, landAddress, admin.address]));
      await expectRevert(() => ethers.deployContract("LandPool", [usdcAddress, ethers.ZeroAddress, admin.address]));
      await expectRevert(() => ethers.deployContract("LandPool", [usdcAddress, landAddress, ethers.ZeroAddress]));
      await expectRevert(() => ethers.deployContract("LandPool", [usdcAddress, usdcAddress, admin.address]));
      await expectRevert(() => ethers.deployContract("LandPool", [landAddress, landAddress, admin.address]));

      await expectRevert(() => usdc.connect(other).setPool(other.address));
      await expectRevert(() => land.connect(other).setPool(other.address));
      await expectRevert(() => usdc.setPool(ethers.ZeroAddress));
      await expectRevert(() => land.setPool(ethers.ZeroAddress));
      await expectRevert(() => usdc.setPool(other.address));
      await expectRevert(() => land.setPool(other.address));
      assert.equal(await usdc.pool(), poolAddress);
      assert.equal(await land.pool(), poolAddress);

      const freshUsdc = await ethers.deployContract("MockUSDC", [admin.address]);
      const freshLand = await ethers.deployContract("LandToken", [admin.address]);
      await Promise.all([freshUsdc.waitForDeployment(), freshLand.waitForDeployment()]);
      assert.equal(await freshUsdc.pool(), ethers.ZeroAddress);
      assert.equal(await freshLand.pool(), ethers.ZeroAddress);
      await (await freshUsdc.setPool(poolAddress)).wait();
      await (await freshLand.setPool(poolAddress)).wait();
      assert.equal(await freshUsdc.pool(), poolAddress);
      assert.equal(await freshLand.pool(), poolAddress);
      await expectRevert(() => freshUsdc.setPool(poolAddress));
      await expectRevert(() => freshLand.setPool(other.address));
    });
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withEmpty(async (fixture) => {
      const { usdc, land, pool, poolAddress, admin, other } = fixture;

      const unbound = await fixture.ethers.deployContract("MockUSDC", [admin.address]);
      await unbound.waitForDeployment();
      await expectRevert(() => unbound.mintInitialSupply());
      await expectRevert(() => unbound.connect(other).mintInitialSupply());

      await expectRevert(() => usdc.mintInitialSupply());
      await expectRevert(() => usdc.connect(other).mintInitialSupply());
      await expectRevert(() => land.mintInitialSupply());
      await expectRevert(() => land.connect(other).mintInitialSupply());
      await expectRevert(() => pool.connect(other).initializeLiquidity());

      await (await pool.initializeLiquidity()).wait();
      assert.equal(await usdc.totalSupply(), USDC_SUPPLY);
      assert.equal(await land.totalSupply(), LAND_SUPPLY);
      assert.equal(await usdc.supplyMinted(), true);
      assert.equal(await land.supplyMinted(), true);
      assert.equal(await usdc.balanceOf(poolAddress), USDC_SUPPLY);
      assert.equal(await land.balanceOf(poolAddress), LAND_SUPPLY);

      await fixture.ethers.provider.send("hardhat_setBalance", [poolAddress, "0x3635C9ADC5DEA00000"]);
      const poolSigner = await fixture.ethers.getImpersonatedSigner(poolAddress);
      await expectRevert(() => usdc.connect(poolSigner).mintInitialSupply());
      await expectRevert(() => land.connect(poolSigner).mintInitialSupply());
      assert.equal(await usdc.totalSupply(), USDC_SUPPLY);
      assert.equal(await land.totalSupply(), LAND_SUPPLY);
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withEmpty(async (fixture) => {
      const { pool, admin, other } = fixture;
      await expectRevert(() => pool.connect(other).initializeLiquidity());
      assert.deepEqual(await snapshot(fixture), {
        walletUsdc: 0n,
        walletLand: 0n,
        poolUsdc: 0n,
        poolLand: 0n,
        usdcSupply: 0n,
        landSupply: 0n,
      });

      await (await pool.initializeLiquidity()).wait();
      assert.equal(await pool.liquidityInitialized(), true);
      assert.deepEqual(await snapshot(fixture, admin), {
        walletUsdc: 0n,
        walletLand: 0n,
        poolUsdc: USDC_SUPPLY,
        poolLand: LAND_SUPPLY,
        usdcSupply: USDC_SUPPLY,
        landSupply: LAND_SUPPLY,
      });
      assert.deepEqual(await snapshot(fixture, other), {
        walletUsdc: 0n,
        walletLand: 0n,
        poolUsdc: USDC_SUPPLY,
        poolLand: LAND_SUPPLY,
        usdcSupply: USDC_SUPPLY,
        landSupply: LAND_SUPPLY,
      });

      await expectRevert(() => pool.initializeLiquidity());
      assert.equal(await pool.liquidityInitialized(), true);
      assert.equal(await usdcOf(fixture, admin), 0n);
      assert.equal(await landOf(fixture, admin), 0n);
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const connection = await network.connect();
    try {
      const { ethers } = connection;
      const [admin] = await ethers.getSigners();
      const decoy = await ethers.deployContract("MockUSDC", [admin.address]);
      await decoy.waitForDeployment();
      const decoyAddress = await decoy.getAddress();

      for (const failingToken of ["land", "usdc"]) {
        const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
        const land = await ethers.deployContract("LandToken", [admin.address]);
        await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);
        const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
        await pool.waitForDeployment();
        const poolAddress = await pool.getAddress();
        await (await usdc.setPool(failingToken === "usdc" ? decoyAddress : poolAddress)).wait();
        await (await land.setPool(failingToken === "land" ? decoyAddress : poolAddress)).wait();

        await expectRevert(() => pool.initializeLiquidity());
        assert.equal(await pool.liquidityInitialized(), false);
        assert.equal(await pool.currentYear(), 0n);
        assert.equal(await usdc.supplyMinted(), false);
        assert.equal(await land.supplyMinted(), false);
        assert.equal(await usdc.totalSupply(), 0n);
        assert.equal(await land.totalSupply(), 0n);
        assert.equal(await usdc.balanceOf(poolAddress), 0n);
        assert.equal(await land.balanceOf(poolAddress), 0n);
        assert.equal(await usdc.balanceOf(admin), 0n);
        assert.equal(await land.balanceOf(admin), 0n);
      }
    } finally {
      await connection.close();
    }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFunded(async (fixture) => {
      assert.deepEqual(await snapshot(fixture), {
        walletUsdc: 100n * PRICE_YEAR_0,
        walletLand: 0n,
        poolUsdc: 900n * PRICE_YEAR_0,
        poolLand: LAND_SUPPLY,
        usdcSupply: USDC_SUPPLY,
        landSupply: LAND_SUPPLY,
      });
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withEmpty(async (fixture) => {
      const { pool } = fixture;
      await (await pool.initializeLiquidity()).wait();

      await (await pool.requestUsdc(1n)).wait();
      assert.equal((await snapshot(fixture)).walletUsdc, 1n);
      assert.equal((await snapshot(fixture)).poolUsdc, USDC_SUPPLY - 1n);

      const second = 12_345_678n;
      await (await pool.requestUsdc(second)).wait();
      assert.equal((await snapshot(fixture)).walletUsdc, 1n + second);
      assert.equal((await snapshot(fixture)).poolUsdc, USDC_SUPPLY - 1n - second);
      assert.equal((await snapshot(fixture)).usdcSupply, USDC_SUPPLY);

      await (await pool.advanceFiveYears()).wait();
      assert.equal(await pool.currentYear(), 5n);
      await (await pool.requestUsdc(1n)).wait();
      assert.deepEqual(await snapshot(fixture), {
        walletUsdc: 2n + second,
        walletLand: 0n,
        poolUsdc: USDC_SUPPLY - 2n - second,
        poolLand: LAND_SUPPLY,
        usdcSupply: USDC_SUPPLY,
        landSupply: LAND_SUPPLY,
      });
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withEmpty(async (fixture) => {
      const { pool, other } = fixture;
      const beforeInit = await snapshot(fixture);
      await expectRevert(() => pool.requestUsdc(1n));
      await expectRevert(() => pool.connect(other).requestUsdc(1n));
      await expectRevert(() => pool.requestUsdc(0n));
      assert.deepEqual(await snapshot(fixture), beforeInit);

      await (await pool.initializeLiquidity()).wait();
      const afterInit = await snapshot(fixture);
      await expectRevert(() => pool.requestUsdc(0n));
      await expectRevert(() => pool.requestUsdc(USDC_SUPPLY + 1n));
      await expectRevert(() => pool.connect(other).requestUsdc(1n));
      assert.deepEqual(await snapshot(fixture), afterInit);
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withEmpty(async (fixture) => {
      const { pool } = fixture;
      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(USDC_SUPPLY)).wait();
      const drained = await snapshot(fixture);
      assert.deepEqual(drained, {
        walletUsdc: USDC_SUPPLY,
        walletLand: 0n,
        poolUsdc: 0n,
        poolLand: LAND_SUPPLY,
        usdcSupply: USDC_SUPPLY,
        landSupply: LAND_SUPPLY,
      });
      await expectRevert(() => pool.requestUsdc(1n));
      assert.deepEqual(await snapshot(fixture), drained);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFunded(async (fixture) => {
      const { usdc, pool, poolAddress } = fixture;
      const cost = 20n * PRICE_YEAR_0;
      await (await usdc.approve(poolAddress, cost)).wait();
      assert.equal(await usdc.allowance(fixture.admin, poolAddress), cost);
      await (await pool.buy(20n)).wait();
      assert.deepEqual(await snapshot(fixture), {
        walletUsdc: 80n * PRICE_YEAR_0,
        walletLand: 20n,
        poolUsdc: 920n * PRICE_YEAR_0,
        poolLand: 80n,
        usdcSupply: USDC_SUPPLY,
        landSupply: LAND_SUPPLY,
      });
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    await withFunded(async (fixture) => {
      const { usdc, land, pool, poolAddress, admin, other } = fixture;
      const funded = await snapshot(fixture);

      await expectRevert(() => pool.buy(0n));
      await expectRevert(() => pool.buy(20n));
      await (await usdc.approve(poolAddress, 20n * PRICE_YEAR_0 - 1n)).wait();
      await expectRevert(() => pool.buy(20n));
      await expectRevert(() => pool.connect(other).buy(1n));
      await (await usdc.connect(other).approve(poolAddress, PRICE_YEAR_0)).wait();
      await expectRevert(() => pool.connect(other).buy(1n));
      await expectRevert(() => pool.buy(101n));
      assert.deepEqual(await snapshot(fixture), funded);

      await (await usdc.approve(poolAddress, 20n * PRICE_YEAR_0)).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      const atYearFive = await snapshot(fixture);

      await expectRevert(() => pool.sell(0n));
      await expectRevert(() => pool.sell(20n));
      await (await land.approve(poolAddress, 19n)).wait();
      await expectRevert(() => pool.sell(20n));
      await expectRevert(() => pool.connect(other).sell(1n));
      await (await land.connect(other).approve(poolAddress, 1n)).wait();
      await expectRevert(() => pool.connect(other).sell(1n));
      assert.equal(await snapshot(fixture).then((value) => value.walletLand), 20n);
      assert.deepEqual(await snapshot(fixture), atYearFive);

      const poolUsdc = await usdc.balanceOf(poolAddress);
      await (await pool.requestUsdc(poolUsdc - (PRICE_YEAR_5 - 1n))).wait();
      const scarce = await snapshot(fixture);
      assert.equal(scarce.poolUsdc, PRICE_YEAR_5 - 1n);
      await (await land.approve(poolAddress, 20n)).wait();
      await expectRevert(() => pool.sell(1n));
      assert.deepEqual(await snapshot(fixture), scarce);
      assert.equal(admin.address, await pool.admin());
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFunded(async (fixture) => {
      const { usdc, land, pool, poolAddress, other } = fixture;
      const beforeBuyFailures = await snapshot(fixture);
      const otherBefore = await snapshot(fixture, other);

      await expectRevert(() => pool.buy(1n));
      await expectRevert(() => pool.buy(100n));
      await (await usdc.approve(poolAddress, 1n)).wait();
      await expectRevert(() => pool.buy(1n));
      assert.deepEqual(await snapshot(fixture), beforeBuyFailures);
      assert.deepEqual(await snapshot(fixture, other), otherBefore);

      await (await usdc.approve(poolAddress, PRICE_YEAR_0)).wait();
      await (await pool.buy(1n)).wait();
      await (await pool.advanceFiveYears()).wait();
      const beforeSellFailures = await snapshot(fixture);

      await expectRevert(() => pool.sell(1n));
      await (await land.approve(poolAddress, 1n)).wait();
      await (await pool.requestUsdc(await usdc.balanceOf(poolAddress))).wait();
      const drained = await snapshot(fixture);
      await expectRevert(() => pool.sell(1n));
      assert.deepEqual(await snapshot(fixture), drained);
      assert.equal(beforeSellFailures.walletLand, 1n);
      assert.equal(drained.walletLand, 1n);
      assert.equal(drained.poolLand, 99n);
      assert.equal(drained.poolUsdc, 0n);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFunded(async (fixture) => {
      const { pool, other } = fixture;
      const before = await snapshot(fixture);
      await expectRevert(() => pool.connect(other).advanceFiveYears());
      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.pricePerLand(), PRICE_YEAR_0);
      assert.deepEqual(await snapshot(fixture), before);

      await (await pool.advanceFiveYears()).wait();
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), PRICE_YEAR_5);
      assert.deepEqual(await snapshot(fixture), before);

      await expectRevert(() => pool.advanceFiveYears());
      await expectRevert(() => pool.connect(other).advanceFiveYears());
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), PRICE_YEAR_5);
      assert.deepEqual(await snapshot(fixture), before);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withEmpty(async (fixture) => {
      const { usdc, land, pool, poolAddress, other } = fixture;
      const genesis = await snapshot(fixture);
      await expectRevert(() => pool.buy(1n));
      await expectRevert(() => pool.sell(1n));
      await expectRevert(() => pool.advanceFiveYears());
      await expectRevert(() => pool.requestUsdc(1n));
      await expectRevert(() => pool.connect(other).advanceFiveYears());
      assert.equal(await pool.liquidityInitialized(), false);
      assert.equal(await pool.currentYear(), 0n);
      assert.deepEqual(await snapshot(fixture), genesis);

      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(100n * PRICE_YEAR_0)).wait();
      await (await usdc.approve(poolAddress, 20n * PRICE_YEAR_0)).wait();
      await (await pool.buy(20n)).wait();
      await (await land.approve(poolAddress, 20n)).wait();
      const yearZero = await snapshot(fixture);
      await expectRevert(() => pool.sell(20n));
      await expectRevert(() => pool.sell(1n));
      assert.equal(await pool.currentYear(), 0n);
      assert.deepEqual(await snapshot(fixture), yearZero);

      await (await pool.advanceFiveYears()).wait();
      await (await usdc.approve(poolAddress, PRICE_YEAR_5)).wait();
      const yearFive = await snapshot(fixture);
      await expectRevert(() => pool.buy(1n));
      await expectRevert(() => pool.buy(20n));
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), PRICE_YEAR_5);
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
      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), PRICE_YEAR_5);
      assert.deepEqual(await snapshot(fixture), beforeAdvance);

      await (await land.approve(poolAddress, 20n)).wait();
      await (await pool.sell(20n)).wait();
      assert.deepEqual(await snapshot(fixture), {
        walletUsdc: 180n * PRICE_YEAR_0,
        walletLand: 0n,
        poolUsdc: 820n * PRICE_YEAR_0,
        poolLand: LAND_SUPPLY,
        usdcSupply: USDC_SUPPLY,
        landSupply: LAND_SUPPLY,
      });
    });
  });
});

function usdcOf(fixture, account) {
  return fixture.usdc.balanceOf(account);
}

function landOf(fixture, account) {
  return fixture.land.balanceOf(account);
}
