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


const USDC = 1_000_000n; // 1 mock USDC in base units

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

async function withEmpty(fn: (f: Fixture) => Promise<void>) {
  const f = await deployEmptyFixture();
  try { await fn(f); } finally { await f.connection.close(); }
}

async function withFunded(fn: (f: Fixture) => Promise<void>) {
  const f = await deployFundedFixture();
  try { await fn(f); } finally { await f.connection.close(); }
}

// Asserts that a transaction reverts with the named custom error.
async function revertsWith(promise: Promise<unknown>, name?: string) {
  await assert.rejects(promise, (err: any) => {
    if (!name) return true;
    const text = `${err?.message ?? ""} ${err?.revert?.name ?? ""} ${err?.data ?? ""}`;
    return text.includes(name);
  });
}

async function snapshot(f: Fixture, wallet: string) {
  return [
    await f.usdc.balanceOf(wallet), await f.land.balanceOf(wallet),
    await f.usdc.balanceOf(f.poolAddress), await f.land.balanceOf(f.poolAddress),
    await f.usdc.totalSupply(), await f.land.totalSupply(),
  ];
}

async function balances(f: Fixture, wallet: string) {
  return {
    walletUsdc: await f.usdc.balanceOf(wallet), walletLand: await f.land.balanceOf(wallet),
    poolUsdc: await f.usdc.balanceOf(f.poolAddress), poolLand: await f.land.balanceOf(f.poolAddress),
  };
}

describe("LandPool simulation", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", () =>
    withEmpty(async (f) => {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.equal(await f.usdc.balanceOf(f.admin.address), 0n);
      assert.equal(await f.land.balanceOf(f.admin.address), 0n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), 0n);
      assert.equal(await f.land.balanceOf(f.poolAddress), 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), 1n * USDC);
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
    }));

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", () =>
    withEmpty(async (f) => {
      const { ethers, admin, other, usdc, land } = f;
      const u = await usdc.getAddress();
      const l = await land.getAddress();
      const zero = ethers.ZeroAddress;
      await revertsWith(ethers.deployContract("MockUSDC", [zero]), "ZeroAddress");
      await revertsWith(ethers.deployContract("LandToken", [zero]), "ZeroAddress");
      await revertsWith(ethers.deployContract("LandPool", [zero, l, admin.address]), "ZeroAddress");
      await revertsWith(ethers.deployContract("LandPool", [u, zero, admin.address]), "ZeroAddress");
      await revertsWith(ethers.deployContract("LandPool", [u, l, zero]), "ZeroAddress");
      await revertsWith(ethers.deployContract("LandPool", [u, u, admin.address]), "IdenticalTokens");

      // Fresh tokens, not yet bound.
      const usdc2 = await ethers.deployContract("MockUSDC", [admin.address]);
      const land2 = await ethers.deployContract("LandToken", [admin.address]);
      for (const token of [usdc2, land2]) {
        await revertsWith(token.connect(other).setPool(f.poolAddress), "NotAdmin");
        await revertsWith(token.setPool(zero), "ZeroAddress");
        await revertsWith(token.setPool(other.address), "PoolNotContract");
        assert.equal(await token.pool(), zero);
        await (await token.setPool(f.poolAddress)).wait();
        assert.equal(await token.pool(), f.poolAddress);
        await revertsWith(token.setPool(f.poolAddress), "PoolAlreadySet");
        await revertsWith(token.setPool(await usdc.getAddress()), "PoolAlreadySet");
        assert.equal(await token.pool(), f.poolAddress);
      }
    }));

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", () =>
    withEmpty(async (f) => {
      const { ethers, admin, other, usdc, land } = f;
      // Unbound token: nobody can mint, not even the admin.
      const loose = await ethers.deployContract("MockUSDC", [admin.address]);
      await revertsWith(loose.mintInitialSupply(), "NotPool");

      for (const token of [usdc, land]) {
        await revertsWith(token.connect(admin).mintInitialSupply(), "NotPool");
        await revertsWith(token.connect(other).mintInitialSupply(), "NotPool");
      }
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);

      // Act as the pool address to prove the one-time flag, not only the pool's own guard.
      await ethers.provider.send("hardhat_setBalance", [f.poolAddress, "0x56BC75E2D63100000"]);
      await ethers.provider.send("hardhat_impersonateAccount", [f.poolAddress]);
      const poolSigner = await ethers.getSigner(f.poolAddress);
      await (await usdc.connect(poolSigner).mintInitialSupply()).wait();
      await (await land.connect(poolSigner).mintInitialSupply()).wait();
      assert.equal(await usdc.balanceOf(f.poolAddress), 1_000n * USDC);
      assert.equal(await land.balanceOf(f.poolAddress), 100n);
      assert.equal(await usdc.supplyMinted(), true);
      assert.equal(await land.supplyMinted(), true);
      await revertsWith(usdc.connect(poolSigner).mintInitialSupply(), "SupplyAlreadyMinted");
      await revertsWith(land.connect(poolSigner).mintInitialSupply(), "SupplyAlreadyMinted");
      assert.equal(await usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await land.totalSupply(), 100n);
      await ethers.provider.send("hardhat_stopImpersonatingAccount", [f.poolAddress]);
    }));

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", () =>
    withEmpty(async (f) => {
      await revertsWith(f.pool.connect(f.other).initializeLiquidity(), "NotAdmin");
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.totalSupply(), 0n);

      await (await f.pool.initializeLiquidity()).wait();
      const b = await balances(f, f.admin.address);
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.equal(b.poolUsdc, 1_000n * USDC);
      assert.equal(b.poolLand, 100n);
      assert.equal(b.walletUsdc, 0n);
      assert.equal(b.walletLand, 0n);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);

      await revertsWith(f.pool.initializeLiquidity(), "AlreadyInitialized");
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    }));

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", () =>
    withEmpty(async (f) => {
      const { ethers, admin, other } = f;
      // A pool whose LAND token is bound to a different address: the USDC mint succeeds, the LAND mint fails.
      const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
      const land = await ethers.deployContract("LandToken", [admin.address]);
      const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
      await (await usdc.setPool(await pool.getAddress())).wait();
      await (await land.setPool(await f.pool.getAddress())).wait(); // some other contract
      await revertsWith(pool.initializeLiquidity(), "NotPool");
      assert.equal(await pool.liquidityInitialized(), false);
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await usdc.supplyMinted(), false);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await land.supplyMinted(), false);

      // Mirror case: the USDC mint fails after... LAND is bound correctly.
      const usdc2 = await ethers.deployContract("MockUSDC", [admin.address]);
      const land2 = await ethers.deployContract("LandToken", [admin.address]);
      const pool2 = await ethers.deployContract("LandPool", [await usdc2.getAddress(), await land2.getAddress(), admin.address]);
      await (await usdc2.setPool(await f.pool.getAddress())).wait();
      await (await land2.setPool(await pool2.getAddress())).wait();
      await revertsWith(pool2.initializeLiquidity(), "NotPool");
      assert.equal(await pool2.liquidityInitialized(), false);
      assert.equal(await usdc2.totalSupply(), 0n);
      assert.equal(await land2.totalSupply(), 0n);
      assert.equal(await land2.supplyMinted(), false);
      void other;
    }));

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", () =>
    withFunded(async (f) => {
      const b = await balances(f, f.admin.address);
      assert.deepEqual(b, { walletUsdc: 100n * USDC, walletLand: 0n, poolUsdc: 900n * USDC, poolLand: 100n });
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    }));

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", () =>
    withFunded(async (f) => {
      await (await f.pool.requestUsdc(1n)).wait();
      let b = await balances(f, f.admin.address);
      assert.equal(b.walletUsdc, 100n * USDC + 1n);
      assert.equal(b.poolUsdc, 900n * USDC - 1n);

      await (await f.pool.requestUsdc(5n * USDC)).wait(); // repeat in Year 0
      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(7n)).wait(); // repeat in Year 5
      b = await balances(f, f.admin.address);
      assert.equal(b.walletUsdc, 105n * USDC + 8n);
      assert.equal(b.poolUsdc, 895n * USDC - 8n);
      assert.equal(b.poolLand, 100n);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
    }));

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", () =>
    withEmpty(async (f) => {
      await revertsWith(f.pool.requestUsdc(1n), "NotInitialized");
      await (await f.pool.initializeLiquidity()).wait();
      const before = await snapshot(f, f.admin.address);
      await revertsWith(f.pool.requestUsdc(0n), "ZeroAmount");
      await revertsWith(f.pool.requestUsdc(1_000n * USDC + 1n), "InsufficientReserves");
      await revertsWith(f.pool.connect(f.other).requestUsdc(1n), "NotAdmin");
      assert.deepEqual(await snapshot(f, f.admin.address), before);
      assert.equal(await f.usdc.balanceOf(f.other.address), 0n);
    }));

  it("allows requesting exactly the available reserve; a later request fails without changing balances", () =>
    withEmpty(async (f) => {
      await (await f.pool.initializeLiquidity()).wait();
      await (await f.pool.requestUsdc(1_000n * USDC)).wait();
      const before = await snapshot(f, f.admin.address);
      assert.equal(before[0], 1_000n * USDC);
      assert.equal(before[2], 0n);
      await revertsWith(f.pool.requestUsdc(1n), "InsufficientReserves");
      assert.deepEqual(await snapshot(f, f.admin.address), before);
    }));

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", () =>
    withFunded(async (f) => {
      assert.equal(await f.pool.pricePerLand(), 1n * USDC);
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      const b = await balances(f, f.admin.address);
      assert.deepEqual(b, { walletUsdc: 80n * USDC, walletLand: 20n, poolUsdc: 920n * USDC, poolLand: 80n });
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    }));

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", () =>
    withFunded(async (f) => {
      const before = await snapshot(f, f.admin.address);
      await revertsWith(f.pool.buy(0n), "ZeroAmount");
      // No approval at all, then too small an approval.
      await revertsWith(f.pool.buy(20n));
      await (await f.usdc.approve(f.poolAddress, 20n * USDC - 1n)).wait();
      await revertsWith(f.pool.buy(20n));
      // Wallet holds 100 USDC; 101 LAND costs 101 (also exceeds the pool's 100 LAND).
      await (await f.usdc.approve(f.poolAddress, 101n * USDC)).wait();
      await revertsWith(f.pool.buy(101n), "InsufficientReserves");
      // Approved, but the buyer has no USDC.
      await (await f.usdc.connect(f.other).approve(f.poolAddress, 10n * USDC)).wait();
      await revertsWith(f.pool.connect(f.other).buy(10n));
      assert.deepEqual(await snapshot(f, f.admin.address), before);
      assert.equal(await f.usdc.balanceOf(f.other.address), 0n);
      assert.equal(await f.land.balanceOf(f.other.address), 0n);

      // Sells: wrong year first, then year-5 failures.
      await revertsWith(f.pool.sell(1n), "WrongYear");
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.pool.advanceFiveYears()).wait();
      const mid = await snapshot(f, f.admin.address);
      await revertsWith(f.pool.sell(0n), "ZeroAmount");
      await revertsWith(f.pool.sell(1n)); // no LAND allowance
      await (await f.land.approve(f.poolAddress, 1n)).wait();
      await revertsWith(f.pool.sell(2n)); // allowance too small
      await revertsWith(f.pool.connect(f.other).sell(1n)); // no LAND in wallet
      assert.deepEqual(await snapshot(f, f.admin.address), mid);
      // Pool cannot cover the payout: drain it to 4 USDC, then 1 LAND (5 USDC) must fail.
      const poolUsdc = await f.usdc.balanceOf(f.poolAddress);
      await (await f.pool.requestUsdc(poolUsdc - 4n * USDC)).wait();
      const drained = await snapshot(f, f.admin.address);
      await revertsWith(f.pool.sell(1n), "InsufficientReserves");
      assert.deepEqual(await snapshot(f, f.admin.address), drained);
    }));

  it("failed buys AND sells leave every wallet/pool token balance unchanged", () =>
    withFunded(async (f) => {
      const start = await snapshot(f, f.admin.address);
      const otherStart = [await f.usdc.balanceOf(f.other.address), await f.land.balanceOf(f.other.address)];
      // Failed buys: zero, unapproved, too large.
      await revertsWith(f.pool.buy(0n));
      await revertsWith(f.pool.buy(5n));
      await revertsWith(f.pool.buy(1_000n));
      // Failed sell in Year 0.
      await revertsWith(f.pool.sell(1n));
      assert.deepEqual(await snapshot(f, f.admin.address), start);

      // Buy 20 for real, move to Year 5, then fail sells.
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.pool.advanceFiveYears()).wait();
      const y5 = await snapshot(f, f.admin.address);
      await revertsWith(f.pool.sell(0n));
      await revertsWith(f.pool.sell(20n)); // unapproved
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await revertsWith(f.pool.sell(21n)); // more than approved/held
      await revertsWith(f.pool.buy(1n)); // buys closed in Year 5
      assert.deepEqual(await snapshot(f, f.admin.address), y5);
      assert.deepEqual([await f.usdc.balanceOf(f.other.address), await f.land.balanceOf(f.other.address)], otherStart);
    }));

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", () =>
    withFunded(async (f) => {
      const before = await snapshot(f, f.admin.address);
      await revertsWith(f.pool.connect(f.other).advanceFiveYears(), "NotAdmin");
      assert.equal(await f.pool.currentYear(), 0n);
      await (await f.pool.advanceFiveYears()).wait();
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
      assert.deepEqual(await snapshot(f, f.admin.address), before);
      await revertsWith(f.pool.advanceFiveYears(), "WrongYear");
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
    }));

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", () =>
    withEmpty(async (f) => {
      await revertsWith(f.pool.buy(1n), "NotInitialized");
      await revertsWith(f.pool.sell(1n), "NotInitialized");
      await revertsWith(f.pool.advanceFiveYears(), "NotInitialized");
      assert.equal(await f.pool.currentYear(), 0n);

      await (await f.pool.initializeLiquidity()).wait();
      await (await f.pool.requestUsdc(100n * USDC)).wait();
      await (await f.usdc.approve(f.poolAddress, 100n * USDC)).wait();
      await (await f.land.approve(f.poolAddress, 100n)).wait();
      await revertsWith(f.pool.sell(1n), "WrongYear"); // Year 0
      await (await f.pool.advanceFiveYears()).wait();
      await revertsWith(f.pool.buy(1n), "WrongYear"); // Year 5
      assert.equal(await f.land.balanceOf(f.admin.address), 0n);
    }));

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", () =>
    withFunded(async (f) => {
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.pool.advanceFiveYears()).wait();
      assert.deepEqual(await balances(f, f.admin.address),
        { walletUsdc: 80n * USDC, walletLand: 20n, poolUsdc: 920n * USDC, poolLand: 80n });
      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.sell(20n)).wait();
      assert.deepEqual(await balances(f, f.admin.address),
        { walletUsdc: 180n * USDC, walletLand: 0n, poolUsdc: 820n * USDC, poolLand: 100n });
      assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
      assert.equal(await f.usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await f.land.totalSupply(), 100n);
    }));
});
