import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";

const USDC = 1_000_000n;

// Reusable fixtures supplied by the assignment.
export async function deployEmptyFixture() {
  const connection = await network.connect();
  try {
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
    return { connection, ethers, admin, other, usdc, land, pool, poolAddress };
  } catch (error) {
    await connection.close();
    throw error;
  }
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

async function withFixture(funded: boolean, run: (f: Fixture) => Promise<void>) {
  const f = await (funded ? deployFundedFixture() : deployEmptyFixture());
  try {
    await run(f);
  } finally {
    await f.connection.close();
  }
}

// Amounts are in base units: USDC has six decimals and LAND has zero.
async function balances(f: Fixture) {
  return Promise.all([
    f.usdc.balanceOf(f.admin.address),
    f.land.balanceOf(f.admin.address),
    f.usdc.balanceOf(f.poolAddress),
    f.land.balanceOf(f.poolAddress),
  ]);
}

async function expectBalances(f: Fixture, walletUsdc: bigint, walletLand: bigint, poolUsdc: bigint, poolLand: bigint) {
  assert.deepEqual(await balances(f), [walletUsdc, walletLand, poolUsdc, poolLand]);
}

async function expectSupplies(f: Fixture, usdc: bigint, land: bigint) {
  assert.equal(await f.usdc.totalSupply(), usdc);
  assert.equal(await f.land.totalSupply(), land);
}

// Handles reverts during estimation, submission, or transaction confirmation.
async function rejectsTx(send: () => Promise<any>, reason: RegExp) {
  await assert.rejects(async () => {
    const tx = await send();
    await tx.wait();
  }, reason);
}

async function buyTwenty(f: Fixture) {
  await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
  await (await f.pool.buy(20n)).wait();
}

describe("LandPool assignment", () => {
  it("starts empty with correct decimals and Year 0", async () => {
    await withFixture(false, async (f) => {
      await expectSupplies(f, 0n, 0n);
      await expectBalances(f, 0n, 0n, 0n, 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), USDC);
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
    });
  });

  it("validates constructors and admin-only one-time pool binding", async () => {
    await withFixture(false, async (f) => {
      const { ethers, admin, other, poolAddress } = f;
      const zero = ethers.ZeroAddress;
      const u = await f.usdc.getAddress();
      const l = await f.land.getAddress();
      for (const name of ["MockUSDC", "LandToken"]) {
        await assert.rejects(async () => {
          const token = await ethers.deployContract(name, [zero]);
          await token.waitForDeployment();
        }, /Invalid admin/);
        const token = await ethers.deployContract(name, [admin.address]);
        await token.waitForDeployment();
        await rejectsTx(() => token.connect(other).setPool(poolAddress), /Admin only/);
        await rejectsTx(() => token.setPool(zero), /Invalid pool/);
        await rejectsTx(() => token.setPool(other.address), /Pool must be a contract/);
        assert.equal(await token.pool(), zero);
        await (await token.setPool(poolAddress)).wait();
        assert.equal(await token.pool(), poolAddress);
        await rejectsTx(() => token.setPool(poolAddress), /Pool already set/);
        assert.equal(await token.pool(), poolAddress);
      }
      for (const [args, reason] of [
        [[zero, l, admin.address], /Invalid USDC address/],
        [[u, zero, admin.address], /Invalid LAND address/],
        [[u, l, zero], /Invalid admin address/],
        [[u, u, admin.address], /Identical token addresses/],
      ] as const) {
        await assert.rejects(async () => {
          const pool = await ethers.deployContract("LandPool", [...args]);
          await pool.waitForDeployment();
        }, reason);
      }
      assert.equal(await f.pool.admin(), admin.address);
      assert.equal(await f.pool.usdc(), u);
      assert.equal(await f.pool.land(), l);
    });
  });

  it("only the configured pool mints each fixed supply once", async () => {
    await withFixture(false, async (f) => {
      for (const token of [f.usdc, f.land]) {
        await rejectsTx(() => token.mintInitialSupply(), /Pool only/);
        await rejectsTx(() => token.connect(f.other).mintInitialSupply(), /Pool only/);
      }
      await expectSupplies(f, 0n, 0n);
      await (await f.pool.initializeLiquidity()).wait();
      await expectSupplies(f, 1000n * USDC, 100n);
      await expectBalances(f, 0n, 0n, 1000n * USDC, 100n);
      // Impersonation is available only on the local simulated network.
      const poolSigner = await f.ethers.getImpersonatedSigner(f.poolAddress);
      await f.connection.provider.request({ method: "hardhat_setBalance", params: [f.poolAddress, "0xDE0B6B3A7640000"] });
      for (const token of [f.usdc, f.land]) {
        assert.equal(await token.supplyMinted(), true);
        await rejectsTx(() => token.connect(poolSigner).mintInitialSupply(), /Supply already minted/);
      }
      await expectSupplies(f, 1000n * USDC, 100n);
      await expectBalances(f, 0n, 0n, 1000n * USDC, 100n);
    });
  });

  it("only admin initializes liquidity once", async () => {
    await withFixture(false, async (f) => {
      await rejectsTx(() => f.pool.connect(f.other).initializeLiquidity(), /Admin only/);
      assert.equal(await f.pool.liquidityInitialized(), false);
      await (await f.pool.initializeLiquidity()).wait();
      assert.equal(await f.pool.liquidityInitialized(), true);
      await expectBalances(f, 0n, 0n, 1000n * USDC, 100n);
      await expectSupplies(f, 1000n * USDC, 100n);
      await rejectsTx(() => f.pool.initializeLiquidity(), /Already initialized/);
      await expectBalances(f, 0n, 0n, 1000n * USDC, 100n);
    });
  });

  it("rolls back both supplies and initialization if either mint fails", async () => {
    await withFixture(false, async (f) => {
      // Deploy new pairs where one token has not been bound to the pool.
      for (const bindUsdc of [true, false]) {
        const usdc = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
        const land = await f.ethers.deployContract("LandToken", [f.admin.address]);
        await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);
        const pool = await f.ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), f.admin.address]);
        await pool.waitForDeployment();
        const address = await pool.getAddress();
        await (await (bindUsdc ? usdc : land).setPool(address)).wait();
        await rejectsTx(() => pool.initializeLiquidity(), /Pool only/);
        assert.equal(await pool.liquidityInitialized(), false);
        assert.equal(await usdc.totalSupply(), 0n);
        assert.equal(await land.totalSupply(), 0n);
        assert.equal(await usdc.supplyMinted(), false);
        assert.equal(await land.supplyMinted(), false);
        assert.equal(await usdc.balanceOf(address), 0n);
        assert.equal(await land.balanceOf(address), 0n);
        // Binding the missing token should allow a subsequent successful initialization.
        await (await (bindUsdc ? land : usdc).setPool(address)).wait();
        await (await pool.initializeLiquidity()).wait();
        assert.equal(await pool.liquidityInitialized(), true);
        assert.equal(await usdc.balanceOf(address), 1000n * USDC);
        assert.equal(await land.balanceOf(address), 100n);
      }
    });
  });

  it("requests 100 USDC from reserves without minting", async () => {
    await withFixture(false, async (f) => {
      await (await f.pool.initializeLiquidity()).wait();
      await expectBalances(f, 0n, 0n, 1000n * USDC, 100n);
      await (await f.pool.requestUsdc(100n * USDC)).wait();
      await expectBalances(f, 100n * USDC, 0n, 900n * USDC, 100n);
      await expectSupplies(f, 1000n * USDC, 100n);
    });
  });

  it("supports exact fractional and repeated USDC requests in either year", async () => {
    await withFixture(true, async (f) => {
      await (await f.pool.requestUsdc(1n)).wait();
      await expectBalances(f, 100n * USDC + 1n, 0n, 900n * USDC - 1n, 100n);
      await (await f.pool.requestUsdc(2n * USDC)).wait();
      await expectBalances(f, 102n * USDC + 1n, 0n, 898n * USDC - 1n, 100n);
      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(3n * USDC)).wait();
      await expectBalances(f, 105n * USDC + 1n, 0n, 895n * USDC - 1n, 100n);
      await expectSupplies(f, 1000n * USDC, 100n);
    });
  });

  it("rejects invalid, unauthorized and pre-initialization requests", async () => {
    await withFixture(false, async (f) => {
      await rejectsTx(() => f.pool.requestUsdc(USDC), /Liquidity not initialized/);
      await (await f.pool.initializeLiquidity()).wait();
      await rejectsTx(() => f.pool.requestUsdc(0n), /Amount must be positive/);
      await rejectsTx(() => f.pool.requestUsdc(1000n * USDC + 1n), /Insufficient USDC reserves/);
      await rejectsTx(() => f.pool.connect(f.other).requestUsdc(USDC), /Admin only/);
      await expectBalances(f, 0n, 0n, 1000n * USDC, 100n);
    });
  });

  it("allows an exact-reserve request and rejects further withdrawals", async () => {
    await withFixture(true, async (f) => {
      await (await f.pool.requestUsdc(900n * USDC)).wait();
      await expectBalances(f, 1000n * USDC, 0n, 0n, 100n);
      await rejectsTx(() => f.pool.requestUsdc(1n), /Insufficient USDC reserves/);
      await expectBalances(f, 1000n * USDC, 0n, 0n, 100n);
      await expectSupplies(f, 1000n * USDC, 100n);
    });
  });

  it("buys 20 LAND for 20 USDC and updates all four balances", async () => {
    await withFixture(true, async (f) => {
      await buyTwenty(f);
      await expectBalances(f, 80n * USDC, 20n, 920n * USDC, 80n);
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
      await expectSupplies(f, 1000n * USDC, 100n);
    });
  });

  it("rejects zero trades, insufficient approvals, balances and reserves", async () => {
    await withFixture(true, async (f) => {
      await rejectsTx(() => f.pool.buy(0n), /Amount must be positive/);
      await rejectsTx(() => f.pool.buy(20n), /Insufficient USDC allowance/);
      await (await f.usdc.connect(f.other).approve(f.poolAddress, USDC)).wait();
      await rejectsTx(() => f.pool.connect(f.other).buy(1n), /Insufficient wallet USDC/);
      await rejectsTx(() => f.pool.buy(101n), /Insufficient LAND reserves/);
      await buyTwenty(f);
      await (await f.pool.advanceFiveYears()).wait();
      await rejectsTx(() => f.pool.sell(0n), /Amount must be positive/);
      await rejectsTx(() => f.pool.sell(20n), /Insufficient LAND allowance/);
      await (await f.land.approve(f.poolAddress, 21n)).wait();
      await rejectsTx(() => f.pool.sell(21n), /Insufficient wallet LAND/);
      await (await f.pool.requestUsdc(920n * USDC)).wait();
      await rejectsTx(() => f.pool.sell(20n), /Insufficient USDC reserves/);
    });
  });

  it("failed buys and sells preserve all wallet and pool balances", async () => {
    await withFixture(true, async (f) => {
      const beforeBuy = await balances(f);
      await rejectsTx(() => f.pool.buy(20n), /Insufficient USDC allowance/);
      assert.deepEqual(await balances(f), beforeBuy);
      await (await f.usdc.approve(f.poolAddress, 1n * USDC)).wait();
      await rejectsTx(() => f.pool.buy(20n), /Insufficient USDC allowance/);
      assert.deepEqual(await balances(f), beforeBuy);
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), USDC);
      await buyTwenty(f);
      await (await f.pool.advanceFiveYears()).wait();
      const beforeSell = await balances(f);
      await rejectsTx(() => f.pool.sell(20n), /Insufficient LAND allowance/);
      assert.deepEqual(await balances(f), beforeSell);
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.requestUsdc(920n * USDC)).wait();
      const beforeNoReserves = await balances(f);
      await rejectsTx(() => f.pool.sell(20n), /Insufficient USDC reserves/);
      assert.deepEqual(await balances(f), beforeNoReserves);
      assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 20n);
      await expectSupplies(f, 1000n * USDC, 100n);
    });
  });

  it("only admin advances once, changes price and preserves balances", async () => {
    await withFixture(true, async (f) => {
      await buyTwenty(f);
      const before = await balances(f);
      await rejectsTx(() => f.pool.connect(f.other).advanceFiveYears(), /Admin only/);
      assert.equal(await f.pool.currentYear(), 0n);
      await (await f.pool.advanceFiveYears()).wait();
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
      assert.deepEqual(await balances(f), before);
      await rejectsTx(() => f.pool.advanceFiveYears(), /Already advanced/);
      assert.equal(await f.pool.currentYear(), 5n);
      assert.deepEqual(await balances(f), before);
      await expectSupplies(f, 1000n * USDC, 100n);
    });
  });

  it("enforces initialization and the permitted trading phases", async () => {
    await withFixture(false, async (f) => {
      await rejectsTx(() => f.pool.buy(1n), /Liquidity not initialized/);
      await rejectsTx(() => f.pool.sell(1n), /Liquidity not initialized/);
      await rejectsTx(() => f.pool.advanceFiveYears(), /Liquidity not initialized/);
      await (await f.pool.initializeLiquidity()).wait();
      await rejectsTx(() => f.pool.sell(1n), /Selling allowed only in Year 5/);
      await (await f.pool.advanceFiveYears()).wait();
      await rejectsTx(() => f.pool.buy(1n), /Buying allowed only in Year 0/);
      await expectBalances(f, 0n, 0n, 1000n * USDC, 100n);
    });
  });

  it("sells 20 LAND for 100 USDC and reaches the final balances", async () => {
    await withFixture(true, async (f) => {
      await buyTwenty(f);
      await (await f.pool.advanceFiveYears()).wait();
      await expectBalances(f, 80n * USDC, 20n, 920n * USDC, 80n);
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.sell(20n)).wait();
      await expectBalances(f, 180n * USDC, 0n, 820n * USDC, 100n);
      assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
      assert.equal(await f.pool.currentYear(), 5n);
      await expectSupplies(f, 1000n * USDC, 100n);
    });
  });
});
