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

// ---------- helpers ----------

const ZERO = "0x0000000000000000000000000000000000000000";
const usdcUnits = (whole: bigint) => whole * 10n ** 6n; // mock USDC has 6 decimals
const INITIAL_USDC = usdcUnits(1_000n);
const INITIAL_LAND = 100n; // LAND has 0 decimals

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

// Runs a test body on a fresh fixture and always closes the connection.
async function withFixture(make: () => Promise<Fixture>, body: (f: Fixture) => Promise<void>) {
  const f = await make();
  try {
    await body(f);
  } finally {
    await f.connection.close();
  }
}

// [wallet USDC, wallet LAND, pool USDC, pool LAND] for the admin/student wallet.
async function balances(f: Fixture, who: string = f.admin.address) {
  return [
    await f.usdc.balanceOf(who),
    await f.land.balanceOf(who),
    await f.usdc.balanceOf(f.poolAddress),
    await f.land.balanceOf(f.poolAddress),
  ];
}

async function expectBalances(f: Fixture, walletUsdc: bigint, walletLand: bigint, poolUsdc: bigint, poolLand: bigint) {
  assert.deepEqual(await balances(f), [walletUsdc, walletLand, poolUsdc, poolLand]);
}

async function send(txPromise: Promise<any>) {
  await (await txPromise).wait();
}

// Deploys tokens and pool, then binds only the listed tokens to the pool.
async function deployPartlyBound(bindUsdc: boolean, bindLand: boolean) {
  const connection = await network.connect();
  const { ethers } = connection;
  const [admin, other] = await ethers.getSigners();
  const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
  const land = await ethers.deployContract("LandToken", [admin.address]);
  const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
  const poolAddress = await pool.getAddress();
  if (bindUsdc) await send(usdc.setPool(poolAddress));
  if (bindLand) await send(land.setPool(poolAddress));
  return { connection, ethers, admin, other, usdc, land, pool, poolAddress };
}

// Buys 100 LAND with the wallet's 100 USDC, then withdraws all pool USDC,
// leaving the pool with 0 USDC so a Year 5 sale cannot be paid.
async function drainPoolUsdc(f: Fixture) {
  await send(f.usdc.approve(f.poolAddress, usdcUnits(100n)));
  await send(f.pool.buy(100n));
  await send(f.pool.requestUsdc(INITIAL_USDC));
  await expectBalances(f, INITIAL_USDC, 100n, 0n, 0n);
}

describe("LandPool assignment tests", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      await expectBalances(f, 0n, 0n, 0n, 0n);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), usdcUnits(1n));
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
      assert.equal(await f.pool.admin(), f.admin.address);
      assert.equal(await f.pool.usdc(), await f.usdc.getAddress());
      assert.equal(await f.pool.land(), await f.land.getAddress());
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    const connection = await network.connect();
    try {
      const { ethers } = connection;
      const [admin, other] = await ethers.getSigners();

      await assert.rejects(ethers.deployContract("MockUSDC", [ZERO]), /MockUSDC: zero admin/);
      await assert.rejects(ethers.deployContract("LandToken", [ZERO]), /LandToken: zero admin/);

      const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
      const land = await ethers.deployContract("LandToken", [admin.address]);
      const usdcAddress = await usdc.getAddress();
      const landAddress = await land.getAddress();

      await assert.rejects(ethers.deployContract("LandPool", [ZERO, landAddress, admin.address]), /zero USDC address/);
      await assert.rejects(ethers.deployContract("LandPool", [usdcAddress, ZERO, admin.address]), /zero LAND address/);
      await assert.rejects(ethers.deployContract("LandPool", [usdcAddress, landAddress, ZERO]), /LandPool: zero admin/);
      await assert.rejects(ethers.deployContract("LandPool", [usdcAddress, usdcAddress, admin.address]), /identical tokens/);

      const pool = await ethers.deployContract("LandPool", [usdcAddress, landAddress, admin.address]);
      const poolAddress = await pool.getAddress();

      for (const [token, name] of [[usdc, "MockUSDC"], [land, "LandToken"]] as const) {
        await assert.rejects((token.connect(other) as any).setPool(poolAddress), new RegExp(`${name}: only admin`));
        await assert.rejects(token.setPool(ZERO), new RegExp(`${name}: zero pool`));
        await assert.rejects(token.setPool(other.address), new RegExp(`${name}: pool must be a contract`));
        assert.equal(await token.pool(), ZERO);

        await send(token.setPool(poolAddress));
        assert.equal(await token.pool(), poolAddress);

        await assert.rejects(token.setPool(poolAddress), new RegExp(`${name}: pool already set`));
        assert.equal(await token.pool(), poolAddress);
      }
    } finally {
      await connection.close();
    }
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      // Neither the admin nor any other wallet can mint directly.
      await assert.rejects(f.usdc.mintInitialSupply(), /MockUSDC: only pool/);
      await assert.rejects((f.usdc.connect(f.other) as any).mintInitialSupply(), /MockUSDC: only pool/);
      await assert.rejects(f.land.mintInitialSupply(), /LandToken: only pool/);
      await assert.rejects((f.land.connect(f.other) as any).mintInitialSupply(), /LandToken: only pool/);
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);

      // The configured pool mints exactly the fixed supplies.
      await send(f.pool.initializeLiquidity());
      assert.equal(await f.usdc.totalSupply(), INITIAL_USDC);
      assert.equal(await f.land.totalSupply(), INITIAL_LAND);
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);

      // No second mint through the pool or directly; supplies stay fixed.
      await assert.rejects(f.pool.initializeLiquidity(), /LandPool: already initialized/);
      await assert.rejects(f.usdc.mintInitialSupply(), /MockUSDC: only pool/);
      await assert.rejects(f.land.mintInitialSupply(), /LandToken: only pool/);
      assert.equal(await f.usdc.totalSupply(), INITIAL_USDC);
      assert.equal(await f.land.totalSupply(), INITIAL_LAND);
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects((f.pool.connect(f.other) as any).initializeLiquidity(), /LandPool: only admin/);
      assert.equal(await f.pool.liquidityInitialized(), false);

      await send(f.pool.initializeLiquidity());
      assert.equal(await f.pool.liquidityInitialized(), true);
      await expectBalances(f, 0n, 0n, INITIAL_USDC, INITIAL_LAND);
      assert.deepEqual(await balances(f, f.other.address), [0n, 0n, INITIAL_USDC, INITIAL_LAND]);

      await assert.rejects(f.pool.initializeLiquidity(), /LandPool: already initialized/);
      await expectBalances(f, 0n, 0n, INITIAL_USDC, INITIAL_LAND);
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    // Case 1: USDC is bound (its mint succeeds first), LAND is not (its mint fails).
    await withFixture(() => deployPartlyBound(true, false), async (f) => {
      await assert.rejects(f.pool.initializeLiquidity(), /LandToken: pool not set/);
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
      assert.equal(await f.pool.liquidityInitialized(), false);
    });
    // Case 2: LAND is bound, USDC is not.
    await withFixture(() => deployPartlyBound(false, true), async (f) => {
      await assert.rejects(f.pool.initializeLiquidity(), /MockUSDC: pool not set/);
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
      assert.equal(await f.pool.liquidityInitialized(), false);
    });
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await expectBalances(f, usdcUnits(100n), 0n, usdcUnits(900n), INITIAL_LAND);
      assert.equal(await f.usdc.totalSupply(), INITIAL_USDC);
      assert.equal(await f.land.totalSupply(), INITIAL_LAND);
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      // Smallest unit: 1 base unit = 0.000001 mock USDC.
      await send(f.pool.requestUsdc(1n));
      await expectBalances(f, usdcUnits(100n) + 1n, 0n, usdcUnits(900n) - 1n, INITIAL_LAND);

      await send(f.pool.requestUsdc(usdcUnits(50n)));
      await expectBalances(f, usdcUnits(150n) + 1n, 0n, usdcUnits(850n) - 1n, INITIAL_LAND);

      await send(f.pool.advanceFiveYears());
      await send(f.pool.requestUsdc(1n));
      await expectBalances(f, usdcUnits(150n) + 2n, 0n, usdcUnits(850n) - 2n, INITIAL_LAND);
      assert.equal(await f.usdc.totalSupply(), INITIAL_USDC);
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.pool.requestUsdc(1n), /LandPool: liquidity not initialized/);
      await expectBalances(f, 0n, 0n, 0n, 0n);

      await send(f.pool.initializeLiquidity());
      await assert.rejects(f.pool.requestUsdc(0n), /LandPool: amount must be positive/);
      await assert.rejects(f.pool.requestUsdc(INITIAL_USDC + 1n), /LandPool: exceeds USDC reserves/);
      await assert.rejects((f.pool.connect(f.other) as any).requestUsdc(1n), /LandPool: only admin/);
      await expectBalances(f, 0n, 0n, INITIAL_USDC, INITIAL_LAND);
      assert.deepEqual(await balances(f, f.other.address), [0n, 0n, INITIAL_USDC, INITIAL_LAND]);
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.pool.requestUsdc(usdcUnits(900n)));
      await expectBalances(f, INITIAL_USDC, 0n, 0n, INITIAL_LAND);

      await assert.rejects(f.pool.requestUsdc(1n), /LandPool: exceeds USDC reserves/);
      await expectBalances(f, INITIAL_USDC, 0n, 0n, INITIAL_LAND);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const cost = 20n * (await f.pool.pricePerLand());
      assert.equal(cost, usdcUnits(20n));

      await send(f.usdc.approve(f.poolAddress, cost));
      await send(f.pool.buy(20n));

      await expectBalances(f, usdcUnits(80n), 20n, usdcUnits(920n), 80n);
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    // Buy side (Year 0).
    await withFixture(deployFundedFixture, async (f) => {
      await assert.rejects(f.pool.buy(0n), /LandPool: amount must be positive/);

      await send(f.usdc.approve(f.poolAddress, usdcUnits(10n)));
      await assert.rejects(f.pool.buy(20n), /LandPool: approve more mock USDC/);

      await send(f.usdc.approve(f.poolAddress, INITIAL_USDC));
      await assert.rejects(f.pool.buy(101n), /LandPool: not enough LAND in pool/);

      // "other" approves but holds no mock USDC.
      await send((f.usdc.connect(f.other) as any).approve(f.poolAddress, usdcUnits(20n)));
      await assert.rejects((f.pool.connect(f.other) as any).buy(20n), /LandPool: not enough mock USDC in wallet/);

      await expectBalances(f, usdcUnits(100n), 0n, usdcUnits(900n), INITIAL_LAND);
    });

    // Sell side (Year 5).
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await send(f.pool.buy(20n));
      await send(f.pool.advanceFiveYears());

      await assert.rejects(f.pool.sell(0n), /LandPool: amount must be positive/);

      await send(f.land.approve(f.poolAddress, 5n));
      await assert.rejects(f.pool.sell(20n), /LandPool: approve more LAND/);

      await send(f.land.approve(f.poolAddress, 100n));
      await assert.rejects(f.pool.sell(21n), /LandPool: not enough LAND in wallet/);

      await expectBalances(f, usdcUnits(80n), 20n, usdcUnits(920n), 80n);
    });

    // Pool cannot pay for a sale.
    await withFixture(deployFundedFixture, async (f) => {
      await drainPoolUsdc(f);
      await send(f.pool.advanceFiveYears());
      await send(f.land.approve(f.poolAddress, 1n));
      await assert.rejects(f.pool.sell(1n), /LandPool: not enough USDC in pool/);
      await expectBalances(f, INITIAL_USDC, 100n, 0n, 0n);
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await send(f.pool.buy(20n));

      const adminBefore = await balances(f);
      const otherBefore = await balances(f, f.other.address);

      // Failed buys at Year 0.
      await assert.rejects(f.pool.buy(0n));
      await assert.rejects(f.pool.buy(30n)); // allowance is now 0
      await assert.rejects((f.pool.connect(f.other) as any).buy(1n));
      // Failed sell at Year 0.
      await send(f.land.approve(f.poolAddress, 20n));
      await assert.rejects(f.pool.sell(20n), /LandPool: selling only at Year 5/);

      await send(f.pool.advanceFiveYears());
      // Failed sells and buy at Year 5.
      await assert.rejects(f.pool.sell(0n));
      await assert.rejects(f.pool.sell(21n));
      await assert.rejects((f.pool.connect(f.other) as any).sell(1n));
      await assert.rejects(f.pool.buy(1n), /LandPool: buying only at Year 0/);

      assert.deepEqual(await balances(f), adminBefore);
      assert.deepEqual(await balances(f, f.other.address), otherBefore);
      await expectBalances(f, usdcUnits(80n), 20n, usdcUnits(920n), 80n);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await send(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await send(f.pool.buy(20n));
      const before = await balances(f);

      await assert.rejects((f.pool.connect(f.other) as any).advanceFiveYears(), /LandPool: only admin/);
      assert.equal(await f.pool.currentYear(), 0n);

      await send(f.pool.advanceFiveYears());
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), usdcUnits(5n));
      assert.deepEqual(await balances(f), before);

      await assert.rejects(f.pool.advanceFiveYears(), /LandPool: already advanced/);
      assert.equal(await f.pool.currentYear(), 5n);
      assert.deepEqual(await balances(f), before);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.pool.buy(1n), /LandPool: liquidity not initialized/);
      await assert.rejects(f.pool.sell(1n), /LandPool: liquidity not initialized/);
      await assert.rejects(f.pool.advanceFiveYears(), /LandPool: liquidity not initialized/);
      assert.equal(await f.pool.currentYear(), 0n);
    });

    await withFixture(deployFundedFixture, async (f) => {
      await send(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await send(f.pool.buy(20n));
      await send(f.land.approve(f.poolAddress, 20n));
      await assert.rejects(f.pool.sell(20n), /LandPool: selling only at Year 5/);

      await send(f.pool.advanceFiveYears());
      await send(f.usdc.approve(f.poolAddress, usdcUnits(5n)));
      await assert.rejects(f.pool.buy(1n), /LandPool: buying only at Year 0/);

      await expectBalances(f, usdcUnits(80n), 20n, usdcUnits(920n), 80n);
    });
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await expectBalances(f, usdcUnits(100n), 0n, usdcUnits(900n), 100n);

      await send(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await send(f.pool.buy(20n));
      await expectBalances(f, usdcUnits(80n), 20n, usdcUnits(920n), 80n);

      await send(f.pool.advanceFiveYears());
      await expectBalances(f, usdcUnits(80n), 20n, usdcUnits(920n), 80n);

      const payout = 20n * (await f.pool.pricePerLand());
      assert.equal(payout, usdcUnits(100n));
      await send(f.land.approve(f.poolAddress, 20n));
      await send(f.pool.sell(20n));

      await expectBalances(f, usdcUnits(180n), 0n, usdcUnits(820n), 100n);
      assert.equal(await f.usdc.totalSupply(), INITIAL_USDC);
      assert.equal(await f.land.totalSupply(), INITIAL_LAND);
    });
  });
});
