
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";

const USDC = 1_000_000n;

export async function deployEmptyFixture() {
  const connection = await network.connect();
  const { ethers } = connection;
  const [admin, other] = await ethers.getSigners();

  const usdc = await ethers.deployContract("MockUSDC", [
    admin.address,
  ]);

  const land = await ethers.deployContract("LandToken", [
    admin.address,
  ]);

  await Promise.all([
    usdc.waitForDeployment(),
    land.waitForDeployment(),
  ]);

  const pool = await ethers.deployContract("LandPool", [
    await usdc.getAddress(),
    await land.getAddress(),
    admin.address,
  ]);

  await pool.waitForDeployment();

  const poolAddress = await pool.getAddress();

  await (await usdc.setPool(poolAddress)).wait();
  await (await land.setPool(poolAddress)).wait();

  return {
    connection,
    ethers,
    admin,
    other,
    usdc,
    land,
    pool,
    poolAddress,
  };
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

async function balances(f: Fixture) {
  return [
    await f.usdc.balanceOf(f.admin.address),
    await f.land.balanceOf(f.admin.address),
    await f.usdc.balanceOf(f.poolAddress),
    await f.land.balanceOf(f.poolAddress),
  ];
}

async function buyTwenty(f: Fixture) {
  await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
  await (await f.pool.buy(20n)).wait();
}

async function withFixture(
  funded: boolean,
  test: (f: Fixture) => Promise<void>
) {
  const f = funded
    ? await deployFundedFixture()
    : await deployEmptyFixture();

  try {
    await test(f);
  } finally {
    await f.connection.close();
  }
}

describe("LAND Pool Assignment", () => {

  // Test 1
  it("starts with zero supplies, balances and Year 0", async () => {
    await withFixture(false, async (f) => {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), USDC);
      assert.equal(await f.pool.liquidityInitialized(), false);

      assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
    });
  });

  // Test 2
  it("validates constructors and pool binding permissions", async () => {
    await withFixture(false, async (f) => {
      const zero = f.ethers.ZeroAddress;
      const u = await f.usdc.getAddress();
      const l = await f.land.getAddress();

      await assert.rejects(async () => {
        await f.ethers.deployContract("MockUSDC", [zero]);
      });

      await assert.rejects(async () => {
        await f.ethers.deployContract("LandToken", [zero]);
      });

      for (const args of [
        [zero, l, f.admin.address],
        [u, zero, f.admin.address],
        [u, l, zero],
        [u, u, f.admin.address],
      ]) {
        await assert.rejects(async () => {
          await f.ethers.deployContract("LandPool", args);
        });
      }

      const token = await f.ethers.deployContract("MockUSDC", [
        f.admin.address,
      ]);

      const landToken = await f.ethers.deployContract("LandToken", [
        f.admin.address,
      ]);

      for (const t of [token, landToken]) {
        await t.waitForDeployment();

        await assert.rejects(
          t.connect(f.other).setPool(f.poolAddress)
        );

        await assert.rejects(t.setPool(zero));
        await assert.rejects(t.setPool(f.other.address));

        await (await t.setPool(f.poolAddress)).wait();

        assert.equal(await t.pool(), f.poolAddress);

        await assert.rejects(t.setPool(f.poolAddress));
      }
    });
  });

  // Test 3
  it("only the configured pool can mint fixed supplies once", async () => {
    await withFixture(false, async (f) => {
      await assert.rejects(f.usdc.mintInitialSupply());
      await assert.rejects(f.land.mintInitialSupply());

      await assert.rejects(
        f.usdc.connect(f.other).mintInitialSupply()
      );

      await assert.rejects(
        f.land.connect(f.other).mintInitialSupply()
      );

      await (await f.pool.initializeLiquidity()).wait();

      assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);

      await f.ethers.provider.send(
        "hardhat_impersonateAccount",
        [f.poolAddress]
      );

      try {
        await f.ethers.provider.send("hardhat_setBalance", [
          f.poolAddress,
          "0x56BC75E2D63100000",
        ]);

        const poolSigner = await f.ethers.getSigner(f.poolAddress);

        await assert.rejects(
          f.usdc.connect(poolSigner).mintInitialSupply()
        );

        await assert.rejects(
          f.land.connect(poolSigner).mintInitialSupply()
        );
      } finally {
        await f.ethers.provider.send(
          "hardhat_stopImpersonatingAccount",
          [f.poolAddress]
        );
      }

      assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });

  // Test 4
  it("only admin initializes liquidity exactly once", async () => {
    await withFixture(false, async (f) => {
      await assert.rejects(
        f.pool.connect(f.other).initializeLiquidity()
      );

      await (await f.pool.initializeLiquidity()).wait();

      assert.equal(await f.pool.liquidityInitialized(), true);

      assert.deepEqual(await balances(f), [
        0n, 0n, 1000n * USDC, 100n,
      ]);

      await assert.rejects(f.pool.initializeLiquidity());
    });
  });

  // Test 5
  it("failed initialization rolls back both supplies and flag", async () => {
    await withFixture(false, async (f) => {
      const usdc = await f.ethers.deployContract("MockUSDC", [
        f.admin.address,
      ]);

      const land = await f.ethers.deployContract("LandToken", [
        f.admin.address,
      ]);

      await Promise.all([
        usdc.waitForDeployment(),
        land.waitForDeployment(),
      ]);

      const pool = await f.ethers.deployContract("LandPool", [
        await usdc.getAddress(),
        await land.getAddress(),
        f.admin.address,
      ]);

      await pool.waitForDeployment();

      const address = await pool.getAddress();

      // Bind USDC but deliberately leave LAND unconfigured.
      await (await usdc.setPool(address)).wait();

      await assert.rejects(pool.initializeLiquidity());

      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await usdc.supplyMinted(), false);
      assert.equal(await land.supplyMinted(), false);
      assert.equal(await usdc.balanceOf(address), 0n);
      assert.equal(await land.balanceOf(address), 0n);
      assert.equal(await pool.liquidityInitialized(), false);

      // Correct the configuration and verify initialization works.
      await (await land.setPool(address)).wait();
      await (await pool.initializeLiquidity()).wait();

      assert.equal(await usdc.totalSupply(), 1000n * USDC);
      assert.equal(await land.totalSupply(), 100n);
      assert.equal(await pool.liquidityInitialized(), true);
    });
  });

  // Test 6
  it("requesting 100 USDC transfers reserves without minting", async () => {
    await withFixture(true, async (f) => {
      assert.deepEqual(await balances(f), [
        100n * USDC, 0n, 900n * USDC, 100n,
      ]);

      assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    });
  });

  // Test 7
  it("supports exact fractional and repeated USDC requests", async () => {
    await withFixture(true, async (f) => {
      await (await f.pool.requestUsdc(1n)).wait();
      await (await f.pool.requestUsdc(10n * USDC)).wait();

      assert.deepEqual(await balances(f), [
        110n * USDC + 1n,
        0n,
        890n * USDC - 1n,
        100n,
      ]);

      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(5n * USDC)).wait();

      assert.deepEqual(await balances(f), [
        115n * USDC + 1n,
        0n,
        885n * USDC - 1n,
        100n,
      ]);

      assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
    });
  });

  // Test 8
  it("rejects invalid USDC requests", async () => {
    await withFixture(false, async (f) => {
      await assert.rejects(f.pool.requestUsdc(USDC));

      await (await f.pool.initializeLiquidity()).wait();

      const before = await balances(f);

      await assert.rejects(f.pool.requestUsdc(0n));

      await assert.rejects(
        f.pool.requestUsdc(1000n * USDC + 1n)
      );

      await assert.rejects(
        f.pool.connect(f.other).requestUsdc(USDC)
      );

      assert.deepEqual(await balances(f), before);
    });
  });

  // Test 9
  it("allows requesting exactly the remaining USDC reserves", async () => {
    await withFixture(true, async (f) => {
      await (await f.pool.requestUsdc(900n * USDC)).wait();

      assert.deepEqual(await balances(f), [
        1000n * USDC, 0n, 0n, 100n,
      ]);

      const before = await balances(f);

      await assert.rejects(f.pool.requestUsdc(1n));

      assert.deepEqual(await balances(f), before);
    });
  });

  // Test 10
  it("buys 20 LAND for 20 USDC", async () => {
    await withFixture(true, async (f) => {
      await buyTwenty(f);

      assert.deepEqual(await balances(f), [
        80n * USDC, 20n, 920n * USDC, 80n,
      ]);
    });
  });

  // Test 11
  it("rejects invalid quantities, approvals, balances and reserves", async () => {
    await withFixture(true, async (f) => {
      await assert.rejects(f.pool.buy(0n));
      await assert.rejects(f.pool.buy(1n));

      await (
        await f.usdc.approve(f.poolAddress, 200n * USDC)
      ).wait();

      await assert.rejects(f.pool.buy(101n));

      await assert.rejects(
        f.pool.connect(f.other).buy(1n)
      );

      await (
        await f.usdc.connect(f.other).approve(
          f.poolAddress, USDC
        )
      ).wait();

      await assert.rejects(
        f.pool.connect(f.other).buy(1n)
      );

      await buyTwenty(f);

      await (await f.pool.advanceFiveYears()).wait();

      await assert.rejects(f.pool.sell(0n));
      await assert.rejects(f.pool.sell(1n));

      await (await f.land.approve(f.poolAddress, 100n)).wait();

      await assert.rejects(f.pool.sell(21n));

      await (await f.pool.requestUsdc(920n * USDC)).wait();

      await assert.rejects(f.pool.sell(20n));
    });
  });

  // Test 12
  it("failed buys and sells do not change token balances", async () => {
    await withFixture(true, async (f) => {
      const beforeBuy = await balances(f);

      await assert.rejects(f.pool.buy(20n));

      assert.deepEqual(await balances(f), beforeBuy);

      await buyTwenty(f);
      await (await f.pool.advanceFiveYears()).wait();

      const beforeSell = await balances(f);

      await assert.rejects(f.pool.sell(20n));

      assert.deepEqual(await balances(f), beforeSell);

      await (await f.land.approve(f.poolAddress, 20n)).wait();

      await (await f.pool.requestUsdc(920n * USDC)).wait();

      const beforeInsufficientReserves = await balances(f);

      await assert.rejects(f.pool.sell(20n));

      assert.deepEqual(
        await balances(f),
        beforeInsufficientReserves
      );
    });
  });

  // Test 13
  it("only admin advances once without moving tokens", async () => {
    await withFixture(true, async (f) => {
      await buyTwenty(f);

      const before = await balances(f);

      await assert.rejects(
        f.pool.connect(f.other).advanceFiveYears()
      );

      await (await f.pool.advanceFiveYears()).wait();

      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
      assert.deepEqual(await balances(f), before);

      await assert.rejects(f.pool.advanceFiveYears());
    });
  });

  // Test 14
  it("rejects trading in incorrect phases or before initialization", async () => {
    await withFixture(false, async (f) => {
      await assert.rejects(f.pool.buy(1n));
      await assert.rejects(f.pool.sell(1n));
      await assert.rejects(f.pool.advanceFiveYears());

      await (await f.pool.initializeLiquidity()).wait();

      await assert.rejects(f.pool.sell(1n));

      await (await f.pool.requestUsdc(100n * USDC)).wait();

      await buyTwenty(f);

      await (await f.pool.advanceFiveYears()).wait();

      await (
        await f.usdc.approve(f.poolAddress, 100n * USDC)
      ).wait();

      await assert.rejects(f.pool.buy(1n));
    });
  });

  // Test 15
  it("sells 20 LAND for 100 USDC and verifies final balances", async () => {
    await withFixture(true, async (f) => {
      await buyTwenty(f);
      await (await f.pool.advanceFiveYears()).wait();

      await (await f.land.approve(f.poolAddress, 20n)).wait();

      await (await f.pool.sell(20n)).wait();

      assert.deepEqual(await balances(f), [
        180n * USDC, 0n, 820n * USDC, 100n,
      ]);

      assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
      assert.equal(await f.pool.currentYear(), 5n);
    });
  });

});
