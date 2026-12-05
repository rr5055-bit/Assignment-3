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

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;
const U = 1_000_000n;
const tx = async (promise: any) => (await promise).wait();
const balances = (f: Fixture) => Promise.all([
  f.usdc.balanceOf(f.admin.address), f.land.balanceOf(f.admin.address),
  f.usdc.balanceOf(f.poolAddress), f.land.balanceOf(f.poolAddress),
]);
async function unchanged(f: Fixture, action: () => Promise<any>) {
  const before = await balances(f);
  await assert.rejects(async () => tx(action()));
  assert.deepEqual(await balances(f), before);
}
function scenario(name: string, funded: boolean, run: (f: Fixture) => Promise<void>) {
  it(name, async () => {
    const f = await (funded ? deployFundedFixture() : deployEmptyFixture());
    try { await run(f); } finally { await f.connection.close(); }
  });
}
async function buy20(f: Fixture) {
  await tx(f.usdc.approve(f.poolAddress, 20n * U));
  await tx(f.pool.buy(20n));
}

describe("LAND exchange", () => {
  scenario("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", false, async f => {
    assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
    assert.equal(await f.usdc.totalSupply(), 0n);
    assert.equal(await f.land.totalSupply(), 0n);
    assert.equal(await f.usdc.decimals(), 6n);
    assert.equal(await f.land.decimals(), 0n);
    assert.equal(await f.pool.currentYear(), 0n);
    assert.equal(await f.pool.pricePerLand(), U);
    assert.equal(await f.pool.liquidityInitialized(), false);
    assert.equal(await f.usdc.supplyMinted(), false);
    assert.equal(await f.land.supplyMinted(), false);
  });

  scenario("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", false, async f => {
    const zero = f.ethers.ZeroAddress;
    const u = await f.usdc.getAddress(), l = await f.land.getAddress(), a = f.admin.address;
    for (const args of [[zero,l,a],[u,zero,a],[u,l,zero],[u,u,a]]) {
      await assert.rejects(async () => (await f.ethers.deployContract("LandPool", args)).waitForDeployment());
    }
    for (const name of ["MockUSDC", "LandToken"]) {
      await assert.rejects(async () => (await f.ethers.deployContract(name, [zero])).waitForDeployment());
      const token = await f.ethers.deployContract(name, [a]);
      await token.waitForDeployment();
      await assert.rejects(async () => tx(token.connect(f.other).setPool(f.poolAddress)), /Admin only/);
      await assert.rejects(async () => tx(token.setPool(zero)), /Invalid pool/);
      await assert.rejects(async () => tx(token.setPool(f.other.address)), /Invalid pool/);
      assert.equal(await token.pool(), zero);
      await tx(token.setPool(f.poolAddress));
      assert.equal(await token.pool(), f.poolAddress);
      await assert.rejects(async () => tx(token.setPool(f.poolAddress)), /Pool already set/);
    }
  });

  scenario("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", false, async f => {
    for (const token of [f.usdc, f.land]) {
      for (const caller of [f.admin, f.other]) {
        await assert.rejects(async () => tx(token.connect(caller).mintInitialSupply()), /Pool only/);
      }
    }
    await tx(f.pool.initializeLiquidity());
    assert.equal(await f.usdc.totalSupply(), 1000n * U);
    assert.equal(await f.land.totalSupply(), 100n);
    // Impersonation is local-test-only: exercise the token's own one-time guard.
    await f.ethers.provider.send("hardhat_setBalance", [f.poolAddress, "0xDE0B6B3A7640000"]);
    await f.ethers.provider.send("hardhat_impersonateAccount", [f.poolAddress]);
    try {
      const poolSigner = await f.ethers.getSigner(f.poolAddress);
      for (const token of [f.usdc, f.land]) {
        assert.equal(await token.supplyMinted(), true);
        await assert.rejects(async () => tx(token.connect(poolSigner).mintInitialSupply()), /Supply already minted/);
      }
    } finally { await f.ethers.provider.send("hardhat_stopImpersonatingAccount", [f.poolAddress]); }
    assert.deepEqual(await balances(f), [0n, 0n, 1000n * U, 100n]);
  });

  scenario("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", false, async f => {
    await assert.rejects(async () => tx(f.pool.connect(f.other).initializeLiquidity()), /Admin only/);
    await tx(f.pool.initializeLiquidity());
    assert.equal(await f.pool.liquidityInitialized(), true);
    assert.deepEqual(await balances(f), [0n, 0n, 1000n * U, 100n]);
    await unchanged(f, () => f.pool.initializeLiquidity());
  });

  scenario("if either initial mint fails, both supplies and liquidityInitialized roll back", false, async f => {
    for (const failFirst of [true, false]) {
      const u = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
      const l = await f.ethers.deployContract("LandToken", [f.admin.address]);
      await Promise.all([u.waitForDeployment(), l.waitForDeployment()]);
      const p = await f.ethers.deployContract("LandPool", [await u.getAddress(), await l.getAddress(), f.admin.address]);
      await p.waitForDeployment();
      const address = await p.getAddress();
      // Leave one token unbound so its mint must fail.
      await tx((failFirst ? l : u).setPool(address));
      await assert.rejects(async () => tx(p.initializeLiquidity()), /Pool only/);
      assert.equal(await p.liquidityInitialized(), false);
      for (const token of [u, l]) {
        assert.equal(await token.totalSupply(), 0n);
        assert.equal(await token.balanceOf(address), 0n);
        assert.equal(await token.supplyMinted(), false);
      }
      await tx((failFirst ? u : l).setPool(address));
      await tx(p.initializeLiquidity());
      assert.equal(await u.balanceOf(address), 1000n * U);
      assert.equal(await l.balanceOf(address), 100n);
    }
  });

  scenario("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", true, async f => {
    assert.deepEqual(await balances(f), [100n * U, 0n, 900n * U, 100n]);
    assert.equal(await f.usdc.totalSupply(), 1000n * U);
    assert.equal(await f.land.totalSupply(), 100n);
  });

  scenario("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", true, async f => {
    await tx(f.pool.requestUsdc(1n));
    assert.deepEqual(await balances(f), [100n * U + 1n, 0n, 900n * U - 1n, 100n]);
    await tx(f.pool.requestUsdc(1234567n));
    await tx(f.pool.advanceFiveYears());
    await tx(f.pool.requestUsdc(2n));
    assert.deepEqual(await balances(f), [100n * U + 1234570n, 0n, 900n * U - 1234570n, 100n]);
    assert.equal(await f.usdc.totalSupply(), 1000n * U);
  });

  scenario("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", false, async f => {
    await unchanged(f, () => f.pool.requestUsdc(U));
    await tx(f.pool.initializeLiquidity());
    await unchanged(f, () => f.pool.requestUsdc(0n));
    await unchanged(f, () => f.pool.requestUsdc(1000n * U + 1n));
    await unchanged(f, () => f.pool.connect(f.other).requestUsdc(U));
  });

  scenario("allows requesting exactly the available reserve; a later request fails without changing balances", true, async f => {
    await tx(f.pool.requestUsdc(900n * U));
    assert.deepEqual(await balances(f), [1000n * U, 0n, 0n, 100n]);
    await unchanged(f, () => f.pool.requestUsdc(1n));
  });

  scenario("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", true, async f => {
    await buy20(f);
    assert.deepEqual(await balances(f), [80n * U, 20n, 920n * U, 80n]);
    assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
  });

  scenario("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", true, async f => {
    await unchanged(f, () => f.pool.buy(0n));
    await unchanged(f, () => f.pool.buy(20n));
    await tx(f.usdc.approve(f.poolAddress, 19n * U));
    await unchanged(f, () => f.pool.buy(20n));
    await tx(f.usdc.approve(f.poolAddress, f.ethers.MaxUint256));
    await unchanged(f, () => f.pool.buy(101n));
    await tx(f.usdc.transfer(f.other.address, 90n * U));
    await unchanged(f, () => f.pool.buy(20n));
    await tx(f.usdc.connect(f.other).transfer(f.admin.address, 90n * U));
    await buy20(f);
    await tx(f.pool.advanceFiveYears());
    await unchanged(f, () => f.pool.sell(0n));
    await unchanged(f, () => f.pool.sell(20n));
    await tx(f.land.approve(f.poolAddress, 19n));
    await unchanged(f, () => f.pool.sell(20n));
    await tx(f.land.approve(f.poolAddress, 100n));
    await unchanged(f, () => f.pool.sell(21n));
    await tx(f.pool.requestUsdc(821n * U));
    await unchanged(f, () => f.pool.sell(20n));
  });

  scenario("failed buys AND sells leave every wallet/pool token balance unchanged", true, async f => {
    await tx(f.usdc.approve(f.poolAddress, 20n * U));
    await tx(f.usdc.transfer(f.other.address, 100n * U));
    await unchanged(f, () => f.pool.buy(20n));
    assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 20n * U);
    await tx(f.usdc.connect(f.other).transfer(f.admin.address, 100n * U));
    await buy20(f);
    await tx(f.pool.advanceFiveYears());
    await tx(f.land.approve(f.poolAddress, 21n));
    await unchanged(f, () => f.pool.sell(21n));
    assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 21n);
    assert.equal(await f.usdc.totalSupply(), 1000n * U);
    assert.equal(await f.land.totalSupply(), 100n);
  });

  scenario("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", true, async f => {
    await buy20(f);
    const before = await balances(f);
    await assert.rejects(async () => tx(f.pool.connect(f.other).advanceFiveYears()), /Admin only/);
    assert.equal(await f.pool.currentYear(), 0n);
    await tx(f.pool.advanceFiveYears());
    assert.equal(await f.pool.currentYear(), 5n);
    assert.equal(await f.pool.pricePerLand(), 5n * U);
    assert.deepEqual(await balances(f), before);
    await assert.rejects(async () => tx(f.pool.advanceFiveYears()), /Year 0 only/);
    assert.deepEqual(await balances(f), before);
  });

  scenario("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", false, async f => {
    await unchanged(f, () => f.pool.buy(1n));
    await unchanged(f, () => f.pool.sell(1n));
    await assert.rejects(async () => tx(f.pool.advanceFiveYears()), /Not initialized/);
    assert.equal(await f.pool.currentYear(), 0n);
    await tx(f.pool.initializeLiquidity());
    await tx(f.pool.requestUsdc(100n * U));
    await buy20(f);
    await tx(f.land.approve(f.poolAddress, 20n));
    await unchanged(f, () => f.pool.sell(20n));
    await tx(f.pool.advanceFiveYears());
    await tx(f.usdc.approve(f.poolAddress, U));
    await unchanged(f, () => f.pool.buy(1n));
  });

  scenario("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", true, async f => {
    await buy20(f);
    await tx(f.pool.advanceFiveYears());
    await tx(f.land.approve(f.poolAddress, 20n));
    await tx(f.pool.sell(20n));
    assert.deepEqual(await balances(f), [180n * U, 0n, 820n * U, 100n]);
    assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
    assert.equal(await f.usdc.totalSupply(), 1000n * U);
    assert.equal(await f.land.totalSupply(), 100n);
    assert.equal(await f.pool.currentYear(), 5n);
  });
});
