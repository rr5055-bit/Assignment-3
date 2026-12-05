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

const USDC = 1_000_000n; // one mock USDC in base units (6 decimals)
const USDC_SUPPLY = 1_000n * USDC;
const LAND_SUPPLY = 100n; // LAND has 0 decimals
const ZERO = "0x0000000000000000000000000000000000000000";

// Runs a test body against a fresh deployment and always closes the connection.
async function withFixture(deploy: () => Promise<Fixture>, body: (f: Fixture) => Promise<void>) {
  const fixture = await deploy();
  try {
    await body(fixture);
  } finally {
    await fixture.connection.close();
  }
}

// Asserts that a call or transaction reverts with the named custom error.
async function expectRevert(action: Promise<unknown>, errorName: string) {
  await assert.rejects(action, (error: Error) => {
    assert.ok(error.message.includes(errorName), `expected ${errorName}, got: ${error.message}`);
    return true;
  });
}

// [wallet USDC, wallet LAND, pool USDC, pool LAND, USDC supply, LAND supply]
async function balances(f: Fixture, wallet: string = f.admin.address) {
  return Promise.all([
    f.usdc.balanceOf(wallet), f.land.balanceOf(wallet),
    f.usdc.balanceOf(f.poolAddress), f.land.balanceOf(f.poolAddress),
    f.usdc.totalSupply(), f.land.totalSupply(),
  ]);
}

async function assertBalances(f: Fixture, walletUsdc: bigint, walletLand: bigint, poolUsdc: bigint, poolLand: bigint, wallet?: string) {
  const [wu, wl, pu, pl] = await balances(f, wallet);
  assert.deepEqual([wu, wl, pu, pl], [walletUsdc, walletLand, poolUsdc, poolLand]);
}

describe("LandPool", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n, 0n, 0n]);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), 1n * USDC);
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
      assert.equal(await f.pool.admin(), f.admin.address);
      assert.equal(await f.pool.usdc(), await f.usdc.getAddress());
      assert.equal(await f.pool.land(), await f.land.getAddress());
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { ethers, admin, other } = f;
      const usdcAddress = await f.usdc.getAddress();
      const landAddress = await f.land.getAddress();

      await expectRevert(ethers.deployContract("MockUSDC", [ZERO]), "ZeroAddress");
      await expectRevert(ethers.deployContract("LandToken", [ZERO]), "ZeroAddress");
      await expectRevert(ethers.deployContract("LandPool", [ZERO, landAddress, admin.address]), "ZeroAddress");
      await expectRevert(ethers.deployContract("LandPool", [usdcAddress, ZERO, admin.address]), "ZeroAddress");
      await expectRevert(ethers.deployContract("LandPool", [usdcAddress, landAddress, ZERO]), "ZeroAddress");
      await expectRevert(ethers.deployContract("LandPool", [usdcAddress, usdcAddress, admin.address]), "IdenticalTokens");

      for (const name of ["MockUSDC", "LandToken"]) {
        const token = await ethers.deployContract(name, [admin.address]);
        await token.waitForDeployment();
        assert.equal(await token.pool(), ZERO);
        await expectRevert(token.connect(other).setPool(f.poolAddress), "NotAdmin");
        await expectRevert(token.setPool(ZERO), "ZeroAddress");
        await expectRevert(token.setPool(other.address), "PoolNotContract"); // a wallet is not a pool contract
        assert.equal(await token.pool(), ZERO);

        await (await token.setPool(f.poolAddress)).wait();
        assert.equal(await token.pool(), f.poolAddress);
        await expectRevert(token.setPool(usdcAddress), "PoolAlreadySet");
        await expectRevert(token.setPool(f.poolAddress), "PoolAlreadySet");
        assert.equal(await token.pool(), f.poolAddress);
      }
    });
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { ethers, admin, other } = f;

      // A token with no pool bound yet cannot be minted by anyone.
      const unbound = await ethers.deployContract("MockUSDC", [admin.address]);
      await unbound.waitForDeployment();
      await expectRevert(unbound.mintInitialSupply(), "NotPool");

      for (const token of [f.usdc, f.land]) {
        await expectRevert(token.mintInitialSupply(), "NotPool"); // admin is not the pool
        await expectRevert(token.connect(other).mintInitialSupply(), "NotPool");
        assert.equal(await token.totalSupply(), 0n);
        assert.equal(await token.supplyMinted(), false);
      }

      // Act as the pool contract itself to exercise the token-level one-time guard.
      await f.connection.provider.request({ method: "hardhat_impersonateAccount", params: [f.poolAddress] });
      await f.connection.provider.request({ method: "hardhat_setBalance", params: [f.poolAddress, "0xde0b6b3a7640000"] });
      const poolSigner = await ethers.getSigner(f.poolAddress);

      for (const [token, supply] of [[f.usdc, USDC_SUPPLY], [f.land, LAND_SUPPLY]] as const) {
        await (await token.connect(poolSigner).mintInitialSupply()).wait();
        assert.equal(await token.supplyMinted(), true);
        assert.equal(await token.totalSupply(), supply);
        assert.equal(await token.balanceOf(f.poolAddress), supply);
        await expectRevert(token.connect(poolSigner).mintInitialSupply(), "SupplyAlreadyMinted");
        await expectRevert(token.mintInitialSupply(), "NotPool");
        assert.equal(await token.totalSupply(), supply);
      }
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await expectRevert(f.pool.connect(f.other).initializeLiquidity(), "NotAdmin");
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n, 0n, 0n]);

      await (await f.pool.initializeLiquidity()).wait();
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);
      assert.deepEqual(await balances(f), [0n, 0n, USDC_SUPPLY, LAND_SUPPLY, USDC_SUPPLY, LAND_SUPPLY]);
      assert.deepEqual((await balances(f, f.other.address)).slice(0, 2), [0n, 0n]);

      await expectRevert(f.pool.initializeLiquidity(), "AlreadyInitialized");
      await expectRevert(f.pool.connect(f.other).initializeLiquidity(), "NotAdmin");
      assert.deepEqual(await balances(f), [0n, 0n, USDC_SUPPLY, LAND_SUPPLY, USDC_SUPPLY, LAND_SUPPLY]);
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { ethers, admin } = f;
      // Each case binds one token to the new pool and the other to a different
      // pool (f.pool), so exactly one of the two mints is rejected with NotPool.
      for (const failing of ["land", "usdc"]) {
        const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
        const land = await ethers.deployContract("LandToken", [admin.address]);
        await Promise.all([usdc.waitForDeployment(), land.waitForDeployment()]);
        const pool = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
        await pool.waitForDeployment();
        const poolAddress = await pool.getAddress();
        await (await usdc.setPool(failing === "usdc" ? f.poolAddress : poolAddress)).wait();
        await (await land.setPool(failing === "land" ? f.poolAddress : poolAddress)).wait();

        await expectRevert(pool.initializeLiquidity(), "NotPool");

        assert.equal(await pool.liquidityInitialized(), false, `${failing} mint failed`);
        assert.equal(await usdc.totalSupply(), 0n);
        assert.equal(await land.totalSupply(), 0n);
        assert.equal(await usdc.supplyMinted(), false);
        assert.equal(await land.supplyMinted(), false);
        assert.equal(await usdc.balanceOf(poolAddress), 0n);
        assert.equal(await land.balanceOf(poolAddress), 0n);
        // The pool stays unusable rather than half-funded.
        await expectRevert(pool.requestUsdc(1n), "NotInitialized");
      }
    });
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await (await f.pool.initializeLiquidity()).wait();
      await (await f.pool.requestUsdc(100n * USDC)).wait();
      assert.deepEqual(await balances(f), [100n * USDC, 0n, 900n * USDC, LAND_SUPPLY, USDC_SUPPLY, LAND_SUPPLY]);
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.pool.requestUsdc(1n)).wait(); // 0.000001 USDC
      await assertBalances(f, 100n * USDC + 1n, 0n, 900n * USDC - 1n, LAND_SUPPLY);

      await (await f.pool.requestUsdc(2_500_000n)).wait(); // 2.5 USDC, still Year 0
      await assertBalances(f, 102_500_001n, 0n, 897_499_999n, LAND_SUPPLY);

      await (await f.pool.advanceFiveYears()).wait();
      await (await f.pool.requestUsdc(1n)).wait();
      await (await f.pool.requestUsdc(7n * USDC)).wait();
      assert.deepEqual(await balances(f), [109_500_002n, 0n, 890_499_998n, LAND_SUPPLY, USDC_SUPPLY, LAND_SUPPLY]);
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await expectRevert(f.pool.requestUsdc(100n * USDC), "NotInitialized");
      assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n, 0n, 0n]);

      await (await f.pool.initializeLiquidity()).wait();
      const before = await balances(f);
      await expectRevert(f.pool.requestUsdc(0n), "ZeroAmount");
      await expectRevert(f.pool.requestUsdc(USDC_SUPPLY + 1n), "InsufficientUsdcReserve");
      await expectRevert(f.pool.connect(f.other).requestUsdc(1n * USDC), "NotAdmin");
      assert.deepEqual(await balances(f), before);
      assert.deepEqual((await balances(f, f.other.address)).slice(0, 2), [0n, 0n]);
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.pool.requestUsdc(900n * USDC)).wait();
      const drained = [USDC_SUPPLY, 0n, 0n, LAND_SUPPLY, USDC_SUPPLY, LAND_SUPPLY];
      assert.deepEqual(await balances(f), drained);

      await expectRevert(f.pool.requestUsdc(1n), "InsufficientUsdcReserve");
      assert.deepEqual(await balances(f), drained);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      await assertBalances(f, 80n * USDC, 20n, 920n * USDC, 80n);
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n); // spent exactly the quote
      assert.equal(await f.usdc.totalSupply(), USDC_SUPPLY);
      assert.equal(await f.land.totalSupply(), LAND_SUPPLY);
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const { usdc, land, pool, poolAddress, other } = f;
      const max = f.ethers.MaxUint256;

      // --- Buying at Year 0 (wallet 100 USDC, pool 900 USDC / 100 LAND) ---
      await expectRevert(pool.buy(0n), "ZeroAmount");
      await expectRevert(pool.buy(20n), "ERC20InsufficientAllowance"); // no approval
      await (await usdc.approve(poolAddress, 20n * USDC - 1n)).wait();
      await expectRevert(pool.buy(20n), "ERC20InsufficientAllowance"); // one base unit short
      await (await usdc.connect(other).approve(poolAddress, max)).wait();
      await expectRevert(pool.connect(other).buy(1n), "ERC20InsufficientBalance"); // wallet holds no USDC
      await (await usdc.approve(poolAddress, max)).wait();
      await expectRevert(pool.buy(101n), "InsufficientLandReserve"); // pool holds only 100 LAND

      // Move to Year 5 with wallet 80 USDC / 20 LAND, pool 920 USDC / 80 LAND.
      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();

      // --- Selling at Year 5 ---
      await expectRevert(pool.sell(0n), "ZeroAmount");
      await expectRevert(pool.sell(20n), "ERC20InsufficientAllowance"); // no LAND approval
      await (await land.approve(poolAddress, 19n)).wait();
      await expectRevert(pool.sell(20n), "ERC20InsufficientAllowance");
      await (await land.connect(other).approve(poolAddress, max)).wait();
      await expectRevert(pool.connect(other).sell(1n), "ERC20InsufficientBalance"); // wallet holds no LAND
      await (await land.approve(poolAddress, max)).wait();
      await expectRevert(pool.sell(21n), "ERC20InsufficientBalance"); // wallet holds only 20 LAND
      await (await pool.requestUsdc(900n * USDC)).wait(); // pool keeps 20 USDC
      await expectRevert(pool.sell(20n), "InsufficientUsdcReserve"); // needs 100 USDC
      await assertBalances(f, 980n * USDC, 20n, 20n * USDC, 80n);
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const { usdc, land, pool, poolAddress, other } = f;
      const snapshot = async () => [...(await balances(f)), ...(await balances(f, other.address)).slice(0, 2)];

      const beforeBuys = await snapshot();
      await assert.rejects(pool.buy(0n));
      await assert.rejects(pool.buy(20n)); // no approval
      await (await usdc.approve(poolAddress, f.ethers.MaxUint256)).wait();
      await assert.rejects(pool.buy(101n)); // more LAND than the pool holds
      await assert.rejects(pool.buy(f.ethers.MaxUint256)); // absurd quantity
      await assert.rejects(pool.connect(other).buy(1n)); // unfunded, unapproved wallet
      await assert.rejects(pool.sell(1n)); // wrong year
      assert.deepEqual(await snapshot(), beforeBuys);

      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();
      await (await pool.requestUsdc(900n * USDC)).wait(); // pool keeps 20 USDC

      const beforeSells = await snapshot();
      assert.deepEqual(beforeSells.slice(0, 4), [980n * USDC, 20n, 20n * USDC, 80n]);
      await assert.rejects(pool.sell(0n));
      await assert.rejects(pool.sell(4n)); // LAND not approved; the LAND leg fails
      await (await land.approve(poolAddress, f.ethers.MaxUint256)).wait();
      await assert.rejects(pool.sell(20n)); // pool cannot pay 100 USDC
      await assert.rejects(pool.sell(21n)); // more LAND than the wallet holds
      await assert.rejects(pool.sell(f.ethers.MaxUint256)); // payout overflows
      await assert.rejects(pool.connect(other).sell(1n));
      await assert.rejects(pool.buy(1n)); // wrong year
      assert.deepEqual(await snapshot(), beforeSells);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      const before = await balances(f);

      await expectRevert(f.pool.connect(f.other).advanceFiveYears(), "NotAdmin");
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), 1n * USDC);

      await (await f.pool.advanceFiveYears()).wait();
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
      assert.deepEqual(await balances(f), before);
      assert.deepEqual(before, [80n * USDC, 20n, 920n * USDC, 80n, USDC_SUPPLY, LAND_SUPPLY]);

      await expectRevert(f.pool.advanceFiveYears(), "WrongYear");
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * USDC);
      assert.deepEqual(await balances(f), before);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const { usdc, land, pool, poolAddress } = f;
      await (await usdc.approve(poolAddress, f.ethers.MaxUint256)).wait();
      await (await land.approve(poolAddress, f.ethers.MaxUint256)).wait();

      await expectRevert(pool.buy(1n), "NotInitialized");
      await expectRevert(pool.sell(1n), "NotInitialized");
      await expectRevert(pool.advanceFiveYears(), "NotInitialized");
      assert.equal(await pool.currentYear(), 0n);

      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(100n * USDC)).wait();
      await (await pool.buy(20n)).wait();
      await expectRevert(pool.sell(20n), "WrongYear"); // Year 0: selling is closed
      await assertBalances(f, 80n * USDC, 20n, 920n * USDC, 80n);

      await (await pool.advanceFiveYears()).wait();
      await expectRevert(pool.buy(1n), "WrongYear"); // Year 5: buying is closed
      await expectRevert(pool.initializeLiquidity(), "WrongYear");
      await assertBalances(f, 80n * USDC, 20n, 920n * USDC, 80n);
    });
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await (await f.usdc.approve(f.poolAddress, 20n * USDC)).wait();
      await (await f.pool.buy(20n)).wait();
      await (await f.pool.advanceFiveYears()).wait();
      await assertBalances(f, 80n * USDC, 20n, 920n * USDC, 80n);

      await (await f.land.approve(f.poolAddress, 20n)).wait();
      await (await f.pool.sell(20n)).wait();
      assert.deepEqual(await balances(f), [180n * USDC, 0n, 820n * USDC, 100n, USDC_SUPPLY, LAND_SUPPLY]);
      assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
    });
  });
});
