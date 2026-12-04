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

const U = (whole: number) => BigInt(whole) * 1_000_000n;
type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

async function mined(tx: Promise<{wait(): Promise<unknown>}>) {
  await (await tx).wait();
}

async function reverted(tx: () => Promise<{wait(): Promise<unknown>}>, reason: RegExp) {
  await assert.rejects(async () => mined(tx()), reason);
}

function scenario(name: string, run: (f: Fixture) => Promise<void>) {
  it(name, async () => {
    const f = await deployEmptyFixture();
    try {
      await run(f);
    } finally {
      await f.connection.close();
    }
  });
}

async function balances(f: Fixture) {
  return Promise.all([
    f.usdc.balanceOf(f.admin.address), f.land.balanceOf(f.admin.address),
    f.usdc.balanceOf(f.poolAddress), f.land.balanceOf(f.poolAddress),
  ]);
}
async function supply(f: Fixture) {
  return Promise.all([f.usdc.totalSupply(), f.land.totalSupply()]);
}
async function begin(f: Fixture) {
  await mined(f.pool.initializeLiquidity());
  await mined(f.pool.requestUsdc(U(100)));
}
async function purchase(f: Fixture) {
  await begin(f);
  await mined(f.usdc.approve(f.poolAddress, U(20)));
  await mined(f.pool.buy(20n));
}

describe("LandPool", () => {
  scenario("starts empty at Year 0 with the configured decimals", async f => {
    assert.deepEqual(await supply(f), [0n, 0n]);
    assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
    assert.equal(await f.pool.currentYear(), 0n);
    assert.equal(await f.pool.pricePerLand(), U(1));
    assert.equal(await f.pool.liquidityInitialized(), false);
    assert.equal(await f.usdc.decimals(), 6n);
    assert.equal(await f.land.decimals(), 0n);
  });

  scenario("validates constructor addresses and binds each pool only once, by admin", async f => {
    const { ethers, other, admin, poolAddress } = f;
    const zero = ethers.ZeroAddress;
    const ua = await f.usdc.getAddress();
    const la = await f.land.getAddress();
    for (const name of ["MockUSDC", "LandToken"]) {
      const factory = await ethers.getContractFactory(name);
      await assert.rejects(() => factory.deploy(zero), /InvalidAddress/);
      const token = await ethers.deployContract(name, [admin.address]);
      await token.waitForDeployment();
      await reverted(() => token.connect(other).setPool(poolAddress), /Unauthorized/);
      await reverted(() => token.setPool(zero), /InvalidAddress/);
      await reverted(() => token.setPool(other.address), /InvalidAddress/);
      assert.equal(await token.pool(), zero);
      await mined(token.setPool(poolAddress));
      assert.equal(await token.pool(), poolAddress);
      await reverted(() => token.setPool(ua), /PoolAlreadySet/);
      assert.equal(await token.pool(), poolAddress);
    }
    const factory = await ethers.getContractFactory("LandPool");
    for (const args of [[zero, la, admin.address], [ua, zero, admin.address],
      [ua, la, zero], [ua, ua, admin.address]]) {
      await assert.rejects(() => factory.deploy(...args), /InvalidAddress/);
    }
  });

  scenario("only the bound pool can mint the fixed supplies, once", async f => {
    for (const token of [f.usdc, f.land]) {
      await reverted(() => token.connect(f.other).mintInitialSupply(), /Unauthorized/);
      await reverted(() => token.mintInitialSupply(), /Unauthorized/);
    }
    await f.ethers.provider.send("hardhat_impersonateAccount", [f.poolAddress]);
    await f.ethers.provider.send("hardhat_setBalance", [f.poolAddress, "0xde0b6b3a7640000"]);
    try {
      const poolSigner = await f.ethers.getSigner(f.poolAddress);
      for (const [token, expected] of [[f.usdc, U(1000)], [f.land, 100n]] as const) {
        await mined(token.connect(poolSigner).mintInitialSupply());
        assert.equal(await token.balanceOf(f.poolAddress), expected);
        assert.equal(await token.totalSupply(), expected);
        assert.equal(await token.supplyMinted(), true);
        await reverted(() => token.connect(poolSigner).mintInitialSupply(), /SupplyAlreadyMinted/);
        assert.equal(await token.totalSupply(), expected);
      }
    } finally {
      await f.ethers.provider.send("hardhat_stopImpersonatingAccount", [f.poolAddress]);
    }
  });

  scenario("only admin initializes once and all supply starts in the pool", async f => {
    await reverted(() => f.pool.connect(f.other).initializeLiquidity(), /Unauthorized/);
    await mined(f.pool.initializeLiquidity());
    assert.equal(await f.pool.liquidityInitialized(), true);
    assert.deepEqual(await balances(f), [0n, 0n, U(1000), 100n]);
    assert.deepEqual(await supply(f), [U(1000), 100n]);
    await reverted(() => f.pool.initializeLiquidity(), /AlreadyInitialized/);
    assert.deepEqual(await balances(f), [0n, 0n, U(1000), 100n]);
  });

  scenario("a failed first or second mint leaves supplies, flags and balances at zero", async f => {
    for (const failSecond of [false, true]) {
      const usdc = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
      const land = await f.ethers.deployContract("LandToken", [f.admin.address]);
      const pool = await f.ethers.deployContract("LandPool", [
        await usdc.getAddress(), await land.getAddress(), f.admin.address,
      ]);
      const address = await pool.getAddress();
      await mined((failSecond ? usdc : land).setPool(address));
      await reverted(() => pool.initializeLiquidity(), /Unauthorized/);
      assert.equal(await pool.liquidityInitialized(), false);
      for (const token of [usdc, land]) {
        assert.equal(await token.supplyMinted(), false);
        assert.equal(await token.totalSupply(), 0n);
        assert.equal(await token.balanceOf(address), 0n);
      }
    }
  });

  scenario("requests exactly 100 USDC without minting", async f => {
    await begin(f);
    assert.deepEqual(await balances(f), [U(100), 0n, U(900), 100n]);
    assert.deepEqual(await supply(f), [U(1000), 100n]);
  });

  scenario("allows repeated requests in both years and a single USDC base unit", async f => {
    await mined(f.pool.initializeLiquidity());
    await mined(f.pool.requestUsdc(1n));
    assert.deepEqual(await balances(f), [1n, 0n, U(1000) - 1n, 100n]);
    await mined(f.pool.requestUsdc(U(1)));
    await mined(f.pool.advanceFiveYears());
    await mined(f.pool.requestUsdc(2n));
    assert.deepEqual(await balances(f), [U(1) + 3n, 0n, U(999) - 3n, 100n]);
  });

  scenario("rejects pre-init, unauthorized, zero and excess requests", async f => {
    await reverted(() => f.pool.requestUsdc(1n), /NotInitialized/);
    await mined(f.pool.initializeLiquidity());
    await reverted(() => f.pool.connect(f.other).requestUsdc(1n), /Unauthorized/);
    await reverted(() => f.pool.requestUsdc(0n), /InvalidAmount/);
    await reverted(() => f.pool.requestUsdc(U(1000) + 1n), /InsufficientReserves/);
    assert.deepEqual(await balances(f), [0n, 0n, U(1000), 100n]);
  });

  scenario("allows exact reserve withdrawal and rejects a later request without mutation", async f => {
    await mined(f.pool.initializeLiquidity());
    await mined(f.pool.requestUsdc(U(1000)));
    let expected = [U(1000), 0n, 0n, 100n];
    assert.deepEqual(await balances(f), expected);
    await reverted(() => f.pool.requestUsdc(1n), /InsufficientReserves/);
    assert.deepEqual(await balances(f), expected);
  });

  scenario("buys 20 LAND with 20 approved mock USDC and verifies four balances", async f => {
    await purchase(f);
    assert.deepEqual(await balances(f), [U(80), 20n, U(920), 80n]);
    assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
  });

  scenario("rejects zero trades, missing approvals, low wallet balances and low reserves", async f => {
    await begin(f);
    await reverted(() => f.pool.buy(0n), /InvalidAmount/);
    await reverted(() => f.pool.buy(1n), /ERC20InsufficientAllowance/);
    await reverted(() => f.pool.buy(101n), /InsufficientReserves/);
    await mined(f.usdc.approve(f.poolAddress, U(20)));
    await mined(f.pool.buy(20n));
    await mined(f.usdc.approve(f.poolAddress, U(1)));
    await reverted(() => f.pool.connect(f.other).buy(1n), /ERC20InsufficientAllowance/);
    await mined(f.usdc.connect(f.other).approve(f.poolAddress, U(1)));
    await reverted(() => f.pool.connect(f.other).buy(1n), /ERC20InsufficientBalance/);
    await mined(f.pool.advanceFiveYears());
    await reverted(() => f.pool.sell(0n), /InvalidAmount/);
    await reverted(() => f.pool.sell(1n), /ERC20InsufficientAllowance/);
    await mined(f.land.approve(f.poolAddress, 21n));
    await reverted(() => f.pool.sell(21n), /ERC20InsufficientBalance/);
    await mined(f.pool.requestUsdc(U(920)));
    await reverted(() => f.pool.sell(1n), /InsufficientReserves/);
  });

  scenario("failed buys and sells preserve all four balances and approvals", async f => {
    await begin(f);
    let before = await balances(f);
    await mined(f.usdc.approve(f.poolAddress, U(19)));
    await reverted(() => f.pool.buy(20n), /ERC20InsufficientAllowance/);
    assert.deepEqual(await balances(f), before);
    assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), U(19));
    await mined(f.usdc.approve(f.poolAddress, U(20)));
    await mined(f.pool.buy(20n));
    await mined(f.pool.advanceFiveYears());
    await mined(f.land.approve(f.poolAddress, 19n));
    before = await balances(f);
    await reverted(() => f.pool.sell(20n), /ERC20InsufficientAllowance/);
    assert.deepEqual(await balances(f), before);
    assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 19n);
    await mined(f.land.approve(f.poolAddress, 20n));
    await mined(f.pool.requestUsdc(U(821)));
    before = await balances(f);
    await reverted(() => f.pool.sell(20n), /InsufficientReserves/);
    assert.deepEqual(await balances(f), before);
    assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 20n);
  });

  scenario("only admin advances once and price changes without moving tokens", async f => {
    await purchase(f);
    const before = await balances(f);
    await reverted(() => f.pool.connect(f.other).advanceFiveYears(), /Unauthorized/);
    assert.equal(await f.pool.currentYear(), 0n);
    await mined(f.pool.advanceFiveYears());
    assert.equal(await f.pool.currentYear(), 5n);
    assert.equal(await f.pool.pricePerLand(), U(5));
    assert.deepEqual(await balances(f), before);
    await reverted(() => f.pool.advanceFiveYears(), /InvalidYear/);
    assert.deepEqual(await balances(f), before);
  });

  scenario("enforces initialization and the correct year for each trade", async f => {
    await reverted(() => f.pool.buy(1n), /NotInitialized/);
    await reverted(() => f.pool.sell(1n), /NotInitialized/);
    await reverted(() => f.pool.advanceFiveYears(), /NotInitialized/);
    await mined(f.pool.initializeLiquidity());
    await reverted(() => f.pool.sell(1n), /InvalidYear/);
    await mined(f.pool.advanceFiveYears());
    await reverted(() => f.pool.buy(1n), /InvalidYear/);
  });

  scenario("sells 20 LAND for 100 USDC and preserves both token supplies", async f => {
    await purchase(f);
    await mined(f.pool.advanceFiveYears());
    await mined(f.land.approve(f.poolAddress, 20n));
    await mined(f.pool.sell(20n));
    assert.deepEqual(await balances(f), [U(180), 0n, U(820), 100n]);
    assert.deepEqual(await supply(f), [U(1000), 100n]);
    assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
  });
});
