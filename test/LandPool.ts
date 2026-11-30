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

const USDC = (n: bigint) => n * 1_000_000n;

async function withFixture<T>(make: () => Promise<any>, fn: (f: any) => Promise<T>) {
  const f = await make();
  try { return await fn(f); } finally { await f.connection.close(); }
}

async function balances(f: any, who: string) {
  return [
    await f.usdc.balanceOf(who), await f.land.balanceOf(who),
    await f.usdc.balanceOf(f.poolAddress), await f.land.balanceOf(f.poolAddress),
  ];
}

describe("LandPool assignment", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", () =>
    withFixture(deployEmptyFixture, async (f) => {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.deepEqual(await balances(f, f.admin.address), [0n, 0n, 0n, 0n]);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), USDC(1n));
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
    }));

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", () =>
    withFixture(deployEmptyFixture, async (f) => {
      const { ethers, admin, other, usdc, land, poolAddress } = f;
      const zero = ethers.ZeroAddress;
      const u = await usdc.getAddress(), l = await land.getAddress();
      await assert.rejects(ethers.deployContract("MockUSDC", [zero]));
      await assert.rejects(ethers.deployContract("LandToken", [zero]));
      await assert.rejects(ethers.deployContract("LandPool", [zero, l, admin.address]));
      await assert.rejects(ethers.deployContract("LandPool", [u, zero, admin.address]));
      await assert.rejects(ethers.deployContract("LandPool", [u, l, zero]));
      await assert.rejects(ethers.deployContract("LandPool", [u, u, admin.address]));

      const freshU = await ethers.deployContract("MockUSDC", [admin.address]);
      const freshL = await ethers.deployContract("LandToken", [admin.address]);
      for (const t of [freshU, freshL]) {
        await assert.rejects(t.connect(other).setPool(poolAddress));   // not admin
        await assert.rejects(t.setPool(zero));                         // zero
        await assert.rejects(t.setPool(other.address));                // not a contract
        await (await t.setPool(poolAddress)).wait();
        assert.equal(await t.pool(), poolAddress);
        await assert.rejects(t.setPool(poolAddress));                  // only once
      }
      assert.equal(await usdc.pool(), poolAddress);
      assert.equal(await land.pool(), poolAddress);
      await assert.rejects(usdc.setPool(poolAddress));
      await assert.rejects(land.setPool(poolAddress));
    }));

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", () =>
    withFixture(deployEmptyFixture, async (f) => {
      const { usdc, land, pool, admin, other } = f;
      for (const signer of [admin, other]) {
        await assert.rejects(usdc.connect(signer).mintInitialSupply());
        await assert.rejects(land.connect(signer).mintInitialSupply());
      }
      await (await pool.initializeLiquidity()).wait();
      assert.equal(await usdc.totalSupply(), USDC(1_000n));
      assert.equal(await land.totalSupply(), 100n);
      assert.equal(await usdc.supplyMinted(), true);
      assert.equal(await land.supplyMinted(), true);
      await assert.rejects(pool.initializeLiquidity());
      await assert.rejects(usdc.connect(admin).mintInitialSupply());
      await assert.rejects(land.connect(other).mintInitialSupply());
      assert.equal(await usdc.totalSupply(), USDC(1_000n));
      assert.equal(await land.totalSupply(), 100n);
    }));

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", () =>
    withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.pool.connect(f.other).initializeLiquidity());
      assert.equal(await f.pool.liquidityInitialized(), false);
      await (await f.pool.initializeLiquidity()).wait();
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.deepEqual(await balances(f, f.admin.address), [0n, 0n, USDC(1_000n), 100n]);
      await assert.rejects(f.pool.initializeLiquidity());
      assert.deepEqual(await balances(f, f.admin.address), [0n, 0n, USDC(1_000n), 100n]);
    }));

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", () =>
    withFixture(deployEmptyFixture, async (f) => {
      const { ethers, admin } = f;
      // Case A: LAND mint fails (LAND is bound to a different pool), after USDC minted.
      const u = await ethers.deployContract("MockUSDC", [admin.address]);
      const l = await ethers.deployContract("LandToken", [admin.address]);
      const a = await ethers.deployContract("LandPool", [await u.getAddress(), await l.getAddress(), admin.address]);
      const decoy = await ethers.deployContract("LandPool", [await u.getAddress(), await l.getAddress(), admin.address]);
      await (await u.setPool(await a.getAddress())).wait();
      await (await l.setPool(await decoy.getAddress())).wait();
      await assert.rejects(a.initializeLiquidity());
      assert.equal(await u.totalSupply(), 0n);
      assert.equal(await l.totalSupply(), 0n);
      assert.equal(await u.supplyMinted(), false);
      assert.equal(await a.liquidityInitialized(), false);

      // Case B: USDC mint fails (USDC pool never set).
      const u2 = await ethers.deployContract("MockUSDC", [admin.address]);
      const l2 = await ethers.deployContract("LandToken", [admin.address]);
      const b = await ethers.deployContract("LandPool", [await u2.getAddress(), await l2.getAddress(), admin.address]);
      await (await l2.setPool(await b.getAddress())).wait();
      await assert.rejects(b.initializeLiquidity());
      assert.equal(await u2.totalSupply(), 0n);
      assert.equal(await l2.totalSupply(), 0n);
      assert.equal(await l2.supplyMinted(), false);
      assert.equal(await b.liquidityInitialized(), false);
    }));

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", () =>
    withFixture(deployFundedFixture, async (f) => {
      assert.deepEqual(await balances(f, f.admin.address), [USDC(100n), 0n, USDC(900n), 100n]);
      assert.equal(await f.usdc.totalSupply(), USDC(1_000n));
      assert.equal(await f.land.totalSupply(), 100n);
    }));

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", () =>
    withFixture(deployFundedFixture, async (f) => {
      const me = f.admin.address;
      await (await f.pool.requestUsdc(1n)).wait();
      assert.equal(await f.usdc.balanceOf(me), USDC(100n) + 1n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), USDC(900n) - 1n);
      await (await f.pool.requestUsdc(USDC(10n))).wait();
      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(USDC(5n))).wait();
      assert.equal(await f.usdc.balanceOf(me), USDC(115n) + 1n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), USDC(885n) - 1n);
      assert.equal(await f.usdc.totalSupply(), USDC(1_000n));
    }));

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", () =>
    withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.pool.requestUsdc(USDC(1n)));               // before init
      await (await f.pool.initializeLiquidity()).wait();
      await assert.rejects(f.pool.requestUsdc(0n));                     // zero
      await assert.rejects(f.pool.requestUsdc(USDC(1_000n) + 1n));      // excess
      await assert.rejects(f.pool.connect(f.other).requestUsdc(USDC(1n))); // non-admin
      assert.deepEqual(await balances(f, f.admin.address), [0n, 0n, USDC(1_000n), 100n]);
      assert.equal(await f.usdc.balanceOf(f.other.address), 0n);
    }));

  it("allows requesting exactly the available reserve; a later request fails without changing balances", () =>
    withFixture(deployFundedFixture, async (f) => {
      await (await f.pool.requestUsdc(USDC(900n))).wait();
      assert.deepEqual(await balances(f, f.admin.address), [USDC(1_000n), 0n, 0n, 100n]);
      await assert.rejects(f.pool.requestUsdc(1n));
      assert.deepEqual(await balances(f, f.admin.address), [USDC(1_000n), 0n, 0n, 100n]);
    }));

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", () =>
    withFixture(deployFundedFixture, async (f) => {
      await (await f.usdc.approve(f.poolAddress, USDC(20n))).wait();
      await (await f.pool.buy(20n)).wait();
      assert.deepEqual(await balances(f, f.admin.address), [USDC(80n), 20n, USDC(920n), 80n]);
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
    }));

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", () =>
    withFixture(deployFundedFixture, async (f) => {
      const { pool, usdc, land, poolAddress, admin, other } = f;
      await (await usdc.approve(poolAddress, USDC(1_000n))).wait();
      await assert.rejects(pool.buy(0n));                                    // zero
      await (await usdc.approve(poolAddress, USDC(19n))).wait();
      await assert.rejects(pool.buy(20n));                                   // approval too low
      await (await usdc.connect(other).approve(poolAddress, USDC(20n))).wait();
      await assert.rejects(pool.connect(other).buy(20n));                    // no USDC in wallet
      await (await pool.requestUsdc(USDC(50n))).wait();                      // wallet 150
      await (await usdc.approve(poolAddress, USDC(150n))).wait();
      await assert.rejects(pool.buy(101n));                                  // pool has only 100 LAND
      await (await usdc.approve(poolAddress, USDC(20n))).wait();
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      await (await land.approve(poolAddress, 20n)).wait();
      await assert.rejects(pool.sell(0n));                                   // zero
      await (await land.approve(poolAddress, 19n)).wait();
      await assert.rejects(pool.sell(20n));                                  // approval too low
      await (await land.connect(other).approve(poolAddress, 1n)).wait();
      await assert.rejects(pool.connect(other).sell(1n));                    // no LAND in wallet
      // drain pool USDC so a sale cannot be paid
      await (await pool.requestUsdc(await usdc.balanceOf(poolAddress) - USDC(99n))).wait();
      await (await land.approve(poolAddress, 20n)).wait();
      await assert.rejects(pool.sell(20n));                                  // pool has 99 < 100 USDC
      assert.equal(await land.balanceOf(admin.address), 20n);
    }));

  it("failed buys AND sells leave every wallet/pool token balance unchanged", () =>
    withFixture(deployFundedFixture, async (f) => {
      const me = f.admin.address;
      const before = await balances(f, me);
      await assert.rejects(f.pool.buy(20n));                 // no approval
      await assert.rejects(f.pool.sell(1n));                 // wrong year
      assert.deepEqual(await balances(f, me), before);
      await (await f.usdc.approve(f.poolAddress, USDC(20n))).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.pool.advanceFiveYears()).wait();
      const mid = await balances(f, me);
      await assert.rejects(f.pool.sell(20n));                // no LAND approval
      await assert.rejects(f.pool.buy(1n));                  // wrong year
      await (await f.land.approve(f.poolAddress, 21n)).wait();
      await assert.rejects(f.pool.sell(21n));                // more LAND than wallet holds
      assert.deepEqual(await balances(f, me), mid);
    }));

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", () =>
    withFixture(deployFundedFixture, async (f) => {
      const before = await balances(f, f.admin.address);
      await assert.rejects(f.pool.connect(f.other).advanceFiveYears());
      assert.equal(await f.pool.currentYear(), 0n);
      await (await f.pool.advanceFiveYears()).wait();
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), USDC(5n));
      assert.deepEqual(await balances(f, f.admin.address), before);
      await assert.rejects(f.pool.advanceFiveYears());
      assert.equal(await f.pool.currentYear(), 5n);
    }));

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", () => (async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assert.rejects(f.pool.buy(1n));
      await assert.rejects(f.pool.sell(1n));
      await assert.rejects(f.pool.advanceFiveYears());
      assert.equal(await f.pool.currentYear(), 0n);
    });
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.usdc.approve(f.poolAddress, USDC(20n))).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await assert.rejects(f.pool.sell(20n));                // Year 0
      await (await f.pool.advanceFiveYears()).wait();
      await (await f.usdc.approve(f.poolAddress, USDC(5n))).wait();
      await assert.rejects(f.pool.buy(1n));                  // Year 5
      await assert.rejects(f.pool.initializeLiquidity());    // not Year 0 / already done
    });
  })());

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", () =>
    withFixture(deployFundedFixture, async (f) => {
      const me = f.admin.address;
      await (await f.usdc.approve(f.poolAddress, USDC(20n))).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.pool.advanceFiveYears()).wait();
      assert.deepEqual(await balances(f, me), [USDC(80n), 20n, USDC(920n), 80n]);
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.sell(20n)).wait();
      assert.deepEqual(await balances(f, me), [USDC(180n), 0n, USDC(820n), 100n]);
      assert.equal(await f.usdc.totalSupply(), USDC(1_000n));
      assert.equal(await f.land.totalSupply(), 100n);
    }));
});
