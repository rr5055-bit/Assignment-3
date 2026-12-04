import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

// Each fixture uses its own local chain.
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

function balances({ admin, usdc, land, poolAddress }: Fixture) {
  return Promise.all([usdc.balanceOf(admin.address), land.balanceOf(admin.address),
    usdc.balanceOf(poolAddress), land.balanceOf(poolAddress)]);
}

function supplies({ usdc, land }: Fixture) {
  return Promise.all([usdc.totalSupply(), land.totalSupply()]);
}

async function buyTwenty({ pool, usdc, poolAddress }: Fixture) {
  await usdc.approve(poolAddress, 20n * U);
  await pool.buy(20n);
}

function scenario(title: string, setup: () => Promise<Fixture>, check: (fixture: Fixture) => Promise<void>) {
  it(title, async () => {
    const fixture = await setup();
    try {
      await check(fixture);
    } finally {
      await fixture.connection.close();
    }
  });
}

describe("LAND exchange", () => {
  scenario("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", deployEmptyFixture, async (f) => {
    const { usdc, land, pool } = f;
    assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
    assert.deepEqual(await supplies(f), [0n, 0n]);
    assert.equal(await usdc.decimals(), 6n);
    assert.equal(await land.decimals(), 0n);
    assert.equal(await pool.currentYear(), 0n);
    assert.equal(await pool.pricePerLand(), U);
    assert.equal(await pool.liquidityInitialized(), false);
  });

  scenario("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", deployEmptyFixture, async (f) => {
    const { ethers, admin, other, usdc, land, poolAddress, pool } = f;
    const zero = ethers.ZeroAddress;
    for (const name of ["MockUSDC", "LandToken"]) {
      await assert.rejects(ethers.deployContract(name, [zero]), /Zero admin/);
      const token = await ethers.deployContract(name, [admin.address]);
      await assert.rejects(token.connect(other).setPool(poolAddress), /Admin only/);
      for (const invalid of [zero, other.address]) {
        await assert.rejects(token.setPool(invalid), /Expected pool contract/);
      }
      await token.setPool(poolAddress);
      assert.equal(await token.pool(), poolAddress);
      await assert.rejects(token.setPool(poolAddress), /Pool already set/);
    }
    for (const args of [[zero, land.target, admin.address], [usdc.target, zero, admin.address],
        [usdc.target, land.target, zero], [usdc.target, usdc.target, admin.address]]) {
      await assert.rejects(ethers.deployContract("LandPool", args), /Zero address|Identical tokens/);
    }
  });

  scenario("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", deployEmptyFixture, async (f) => {
    const { ethers, other, usdc, land, poolAddress, pool } = f;
    for (const token of [usdc, land]) {
      await assert.rejects(token.mintInitialSupply(), /Pool only/);
      await assert.rejects(token.connect(other).mintInitialSupply(), /Pool only/);
    }
    await pool.initializeLiquidity();
    for (const token of [usdc, land]) {
      assert.equal(await token.supplyMinted(), true);
      await assert.rejects(ethers.provider.call({ from: poolAddress, to: token.target,
        data: token.interface.encodeFunctionData("mintInitialSupply") }), /Already minted/);
    }
    assert.deepEqual(await supplies(f), [1000n * U, 100n]);
  });

  scenario("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", deployEmptyFixture, async (f) => {
    const { other, pool } = f;
    await assert.rejects(pool.connect(other).initializeLiquidity(), /Admin only/);
    await pool.initializeLiquidity();
    assert.equal(await pool.liquidityInitialized(), true);
    await assert.rejects(pool.initializeLiquidity(), /Already initialized/);
    assert.deepEqual(await balances(f), [0n, 0n, 1000n * U, 100n]);
  });

  scenario("if either initial mint fails, both supplies and liquidityInitialized roll back", deployEmptyFixture, async (f) => {
    const { ethers, admin } = f;
    for (const bindFirst of [true, false]) {
      const a = await ethers.deployContract("MockUSDC", [admin.address]);
      const b = await ethers.deployContract("LandToken", [admin.address]);
      const p = await ethers.deployContract("LandPool", [a.target, b.target, admin.address]);
      await (bindFirst ? a : b).setPool(p.target);
      await assert.rejects(p.initializeLiquidity(), /Pool only/);
      assert.equal(await p.liquidityInitialized(), false);
      for (const token of [a, b]) {
        assert.equal(await token.totalSupply(), 0n);
        assert.equal(await token.supplyMinted(), false);
      }
    }
  });

  scenario("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", deployFundedFixture, async (f) => {
    assert.deepEqual(await balances(f), [100n * U, 0n, 900n * U, 100n]);
    assert.deepEqual(await supplies(f), [1000n * U, 100n]);
  });

  scenario("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", deployFundedFixture, async (f) => {
    const { pool } = f;
    await pool.requestUsdc(1n);
    await pool.advanceFiveYears();
    await pool.requestUsdc(37n);
    assert.deepEqual(await balances(f), [100n * U + 38n, 0n, 900n * U - 38n, 100n]);
  });

  scenario("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", deployEmptyFixture, async (f) => {
    const { other, pool } = f;
    await assert.rejects(pool.requestUsdc(1n), /Initialize first/);
    await pool.initializeLiquidity();
    await assert.rejects(pool.requestUsdc(0n), /Zero amount/);
    await assert.rejects(pool.requestUsdc(1000n * U + 1n), /ERC20InsufficientBalance/);
    await assert.rejects(pool.connect(other).requestUsdc(1n), /Admin only/);
    assert.deepEqual(await balances(f), [0n, 0n, 1000n * U, 100n]);
  });

  scenario("allows requesting exactly the available reserve; a later request fails without changing balances", deployFundedFixture, async (f) => {
    const { pool } = f;
    await pool.requestUsdc(900n * U);
    await assert.rejects(pool.requestUsdc(1n), /ERC20InsufficientBalance/);
    assert.deepEqual(await balances(f), [1000n * U, 0n, 0n, 100n]);
  });

  scenario("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", deployFundedFixture, async (f) => {
    await buyTwenty(f);
    assert.deepEqual(await balances(f), [80n * U, 20n, 920n * U, 80n]);
  });

  scenario("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", deployFundedFixture, async (f) => {
    const { usdc, land, poolAddress, pool } = f;
    await assert.rejects(pool.buy(0n), /Zero amount/);
    await assert.rejects(pool.buy(1n), /ERC20InsufficientAllowance/);
    await usdc.approve(poolAddress, 101n * U);
    await assert.rejects(pool.buy(101n), /ERC20InsufficientBalance/);
    await pool.requestUsdc(1n * U);
    await assert.rejects(pool.buy(101n), /ERC20InsufficientBalance/);
    await buyTwenty(f);
    await pool.advanceFiveYears();
    await assert.rejects(pool.sell(0n), /Zero amount/);
    await assert.rejects(pool.sell(1n), /ERC20InsufficientAllowance/);
    await land.approve(poolAddress, 21n);
    await assert.rejects(pool.sell(21n), /ERC20InsufficientBalance/);
    await pool.requestUsdc(await usdc.balanceOf(poolAddress));
    await assert.rejects(pool.sell(1n), /ERC20InsufficientBalance/);
  });

  scenario("failed buys AND sells leave every wallet/pool token balance unchanged", deployFundedFixture, async (f) => {
    const { usdc, land, poolAddress, pool } = f;
    await pool.requestUsdc(U);
    await usdc.approve(poolAddress, 101n * U);
    const beforeBuy = await balances(f);
    await assert.rejects(pool.buy(101n), /ERC20InsufficientBalance/);
    assert.deepEqual(await balances(f), beforeBuy);
    await buyTwenty(f);
    await pool.advanceFiveYears();
    await pool.requestUsdc(await usdc.balanceOf(poolAddress));
    await land.approve(poolAddress, 20n);
    const beforeSell = await balances(f);
    await assert.rejects(pool.sell(20n), /ERC20InsufficientBalance/);
    assert.deepEqual(await balances(f), beforeSell);
  });

  scenario("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", deployFundedFixture, async (f) => {
    const { other, pool } = f;
    const before = await balances(f);
    await assert.rejects(pool.connect(other).advanceFiveYears(), /Admin only/);
    await pool.advanceFiveYears();
    assert.equal(await pool.currentYear(), 5n);
    assert.equal(await pool.pricePerLand(), 5n * U);
    await assert.rejects(pool.advanceFiveYears(), /Cannot advance/);
    assert.deepEqual(await balances(f), before);
  });

  scenario("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", deployEmptyFixture, async (f) => {
    const { pool } = f;
    await assert.rejects(pool.buy(1n), /Buying unavailable/);
    await assert.rejects(pool.sell(1n), /Selling unavailable/);
    await assert.rejects(pool.advanceFiveYears(), /Cannot advance/);
    await pool.initializeLiquidity();
    await assert.rejects(pool.sell(1n), /Selling unavailable/);
    await pool.advanceFiveYears();
    await assert.rejects(pool.buy(1n), /Buying unavailable/);
  });

  scenario("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", deployFundedFixture, async (f) => {
    const { land, poolAddress, pool } = f;
    await buyTwenty(f);
    await pool.advanceFiveYears();
    await land.approve(poolAddress, 20n);
    await pool.sell(20n);
    assert.deepEqual(await balances(f), [180n * U, 0n, 820n * U, 100n]);
    assert.deepEqual(await supplies(f), [1000n * U, 100n]);
  });
});
