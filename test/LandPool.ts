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

// Mock USDC has 6 decimals, so whole USDC to base units.
const usdcUnits = (whole: bigint) => whole * 10n ** 6n;

/** Runs `body` with a fresh fixture and always closes its connection. */
async function withFixture(deploy: () => Promise<Fixture>, body: (fixture: Fixture) => Promise<void>) {
  const fixture = await deploy();
  try {
    await body(fixture);
  } finally {
    await fixture.connection.close();
  }
}

/** Sends a transaction and waits until it is mined. */
async function mine(transaction: Promise<{ wait(): Promise<unknown> }>) {
  await (await transaction).wait();
}

/** Asserts `action` reverts with the custom error `errorName` declared in `source`'s ABI. */
async function assertReverts(action: Promise<unknown>, source: { interface: { getError(name: string): { selector: string } | null } }, errorName: string) {
  const selector = source.interface.getError(errorName)?.selector;
  assert.ok(selector, `${errorName} is not in the ABI`);
  await assert.rejects(action, (error: { data?: string }) => {
    assert.equal(error.data?.slice(0, 10), selector, `expected revert with ${errorName}`);
    return true;
  });
}

/** Reads wallet (admin), other and pool balances of both tokens, plus both total supplies. */
async function snapshot(f: Fixture) {
  const holders = [f.admin.address, f.other.address, f.poolAddress];
  return {
    usdc: await Promise.all(holders.map((holder) => f.usdc.balanceOf(holder))),
    land: await Promise.all(holders.map((holder) => f.land.balanceOf(holder))),
    totalSupply: [await f.usdc.totalSupply(), await f.land.totalSupply()],
  };
}

/** Asserts the admin wallet and pool hold exactly these mock USDC and LAND amounts. */
async function assertBalances(f: Fixture, wallet: [bigint, bigint], pool: [bigint, bigint]) {
  assert.deepEqual(
    [await f.usdc.balanceOf(f.admin.address), await f.land.balanceOf(f.admin.address)],
    [usdcUnits(wallet[0]), wallet[1]],
    "wallet mock USDC / LAND",
  );
  assert.deepEqual(
    [await f.usdc.balanceOf(f.poolAddress), await f.land.balanceOf(f.poolAddress)],
    [usdcUnits(pool[0]), pool[1]],
    "pool mock USDC / LAND",
  );
}

/** Deploys tokens and a pool that are not wired together yet. */
async function deployUnwired(f: Fixture) {
  const usdc = await f.ethers.deployContract("MockUSDC", [f.admin.address]);
  const land = await f.ethers.deployContract("LandToken", [f.admin.address]);
  const pool = await f.ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), f.admin.address]);
  return { usdc, land, pool, poolAddress: await pool.getAddress() };
}

describe("LandPool assignment", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      assert.deepEqual(await snapshot(f), { usdc: [0n, 0n, 0n], land: [0n, 0n, 0n], totalSupply: [0n, 0n] });
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), usdcUnits(1n));
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
      assert.equal(await f.pool.usdc(), await f.usdc.getAddress());
      assert.equal(await f.pool.land(), await f.land.getAddress());
      assert.equal(await f.pool.admin(), f.admin.address);
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const zero = f.ethers.ZeroAddress;
      const usdcAddress = await f.usdc.getAddress();
      const landAddress = await f.land.getAddress();
      const poolFactory = await f.ethers.getContractFactory("LandPool");

      await assertReverts(f.ethers.deployContract("LandPool", [zero, landAddress, f.admin.address]), poolFactory, "ZeroAddress");
      await assertReverts(f.ethers.deployContract("LandPool", [usdcAddress, zero, f.admin.address]), poolFactory, "ZeroAddress");
      await assertReverts(f.ethers.deployContract("LandPool", [usdcAddress, landAddress, zero]), poolFactory, "ZeroAddress");
      await assertReverts(f.ethers.deployContract("LandPool", [usdcAddress, usdcAddress, f.admin.address]), poolFactory, "SameToken");

      for (const name of ["MockUSDC", "LandToken"]) {
        const factory = await f.ethers.getContractFactory(name);
        await assertReverts(f.ethers.deployContract(name, [zero]), factory, "ZeroAddress");

        const token = await f.ethers.deployContract(name, [f.admin.address]);
        await assertReverts(token.connect(f.other).setPool(f.poolAddress), token, "NotAdmin");
        await assertReverts(token.setPool(zero), token, "ZeroAddress");
        assert.equal(await token.pool(), zero);

        await mine(token.setPool(f.poolAddress));
        assert.equal(await token.pool(), f.poolAddress);
        await assertReverts(token.setPool(f.other.address), token, "PoolAlreadySet");
        assert.equal(await token.pool(), f.poolAddress);
      }
    });
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      const cases = [
        { name: "MockUSDC", supply: usdcUnits(1_000n) },
        { name: "LandToken", supply: 100n },
      ];
      for (const { name, supply } of cases) {
        const token = await f.ethers.deployContract(name, [f.admin.address]);

        // No pool configured yet: nobody can mint.
        await assertReverts(token.mintInitialSupply(), token, "NotPool");

        // An externally owned account stands in for the pool so the token can be called directly.
        await mine(token.setPool(f.other.address));
        await assertReverts(token.mintInitialSupply(), token, "NotPool");
        assert.equal(await token.totalSupply(), 0n);

        await mine(token.connect(f.other).mintInitialSupply());
        assert.equal(await token.balanceOf(f.other.address), supply);
        assert.equal(await token.totalSupply(), supply);
        assert.equal(await token.supplyMinted(), true);

        await assertReverts(token.connect(f.other).mintInitialSupply(), token, "SupplyAlreadyMinted");
        assert.equal(await token.totalSupply(), supply);
      }
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assertReverts(f.pool.connect(f.other).initializeLiquidity(), f.pool, "NotAdmin");
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.totalSupply(), 0n);

      await mine(f.pool.initializeLiquidity());
      await assertBalances(f, [0n, 0n], [1_000n, 100n]);
      assert.deepEqual((await snapshot(f)).totalSupply, [usdcUnits(1_000n), 100n]);
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);

      await assertReverts(f.pool.initializeLiquidity(), f.pool, "AlreadyInitialized");
      await assertBalances(f, [0n, 0n], [1_000n, 100n]);
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      // LAND is bound to someone else, so its mint fails after the USDC mint succeeded.
      const landFails = await deployUnwired(f);
      await mine(landFails.usdc.setPool(landFails.poolAddress));
      await mine(landFails.land.setPool(f.other.address));
      await assertReverts(landFails.pool.initializeLiquidity(), landFails.land, "NotPool");
      assert.equal(await landFails.usdc.totalSupply(), 0n);
      assert.equal(await landFails.usdc.supplyMinted(), false);
      assert.equal(await landFails.land.totalSupply(), 0n);
      assert.equal(await landFails.pool.liquidityInitialized(), false);

      // USDC is bound to someone else, so the first mint fails.
      const usdcFails = await deployUnwired(f);
      await mine(usdcFails.usdc.setPool(f.other.address));
      await mine(usdcFails.land.setPool(usdcFails.poolAddress));
      await assertReverts(usdcFails.pool.initializeLiquidity(), usdcFails.usdc, "NotPool");
      assert.equal(await usdcFails.usdc.totalSupply(), 0n);
      assert.equal(await usdcFails.land.totalSupply(), 0n);
      assert.equal(await usdcFails.land.supplyMinted(), false);
      assert.equal(await usdcFails.pool.liquidityInitialized(), false);

      // A pool never wired to the tokens cannot initialize either.
      const unwired = await deployUnwired(f);
      await assertReverts(unwired.pool.initializeLiquidity(), unwired.usdc, "NotPool");
      assert.equal(await unwired.pool.liquidityInitialized(), false);
    });
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await mine(f.pool.initializeLiquidity());
      await mine(f.pool.requestUsdc(usdcUnits(100n)));
      await assertBalances(f, [100n, 0n], [900n, 100n]);
      assert.deepEqual((await snapshot(f)).totalSupply, [usdcUnits(1_000n), 100n]);
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await mine(f.pool.initializeLiquidity());

      await mine(f.pool.requestUsdc(1n));
      assert.equal(await f.usdc.balanceOf(f.admin.address), 1n);
      assert.equal(await f.usdc.balanceOf(f.poolAddress), usdcUnits(1_000n) - 1n);

      await mine(f.pool.requestUsdc(1_234_567n));
      assert.equal(await f.usdc.balanceOf(f.admin.address), 1_234_568n);

      await mine(f.pool.advanceFiveYears());
      await mine(f.pool.requestUsdc(usdcUnits(5n)));
      assert.equal(await f.usdc.balanceOf(f.admin.address), 1_234_568n + usdcUnits(5n));
      assert.equal(await f.usdc.balanceOf(f.poolAddress), usdcUnits(1_000n) - 1_234_568n - usdcUnits(5n));
      assert.equal(await f.usdc.totalSupply(), usdcUnits(1_000n));
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assertReverts(f.pool.requestUsdc(1n), f.pool, "NotInitialized");
      await assertReverts(f.pool.connect(f.other).requestUsdc(1n), f.pool, "NotAdmin");

      await mine(f.pool.initializeLiquidity());
      const before = await snapshot(f);
      await assertReverts(f.pool.requestUsdc(0n), f.pool, "ZeroAmount");
      await assertReverts(f.pool.requestUsdc(usdcUnits(1_000n) + 1n), f.pool, "InsufficientReserves");
      await assertReverts(f.pool.connect(f.other).requestUsdc(1n), f.pool, "NotAdmin");
      assert.deepEqual(await snapshot(f), before);
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await mine(f.pool.initializeLiquidity());
      await mine(f.pool.requestUsdc(usdcUnits(1_000n)));
      await assertBalances(f, [1_000n, 0n], [0n, 100n]);

      const before = await snapshot(f);
      await assertReverts(f.pool.requestUsdc(1n), f.pool, "InsufficientReserves");
      assert.deepEqual(await snapshot(f), before);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      await assertBalances(f, [100n, 0n], [900n, 100n]);

      const cost = 20n * (await f.pool.pricePerLand());
      assert.equal(cost, 20n * 10n ** 6n);
      await mine(f.usdc.approve(f.poolAddress, cost));
      await mine(f.pool.buy(20n));

      await assertBalances(f, [80n, 20n], [920n, 80n]);
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
      assert.deepEqual((await snapshot(f)).totalSupply, [usdcUnits(1_000n), 100n]);
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      // Buys at Year 0.
      await assertReverts(f.pool.buy(0n), f.pool, "ZeroAmount");
      await assertReverts(f.pool.buy(10n), f.usdc, "ERC20InsufficientAllowance");

      await mine(f.usdc.approve(f.poolAddress, usdcUnits(19n)));
      await assertReverts(f.pool.buy(20n), f.usdc, "ERC20InsufficientAllowance");

      await mine(f.usdc.connect(f.other).approve(f.poolAddress, usdcUnits(10n)));
      await assertReverts(f.pool.connect(f.other).buy(10n), f.usdc, "ERC20InsufficientBalance");

      // The pool only holds 100 LAND even though the wallet can pay for 101.
      await mine(f.pool.requestUsdc(usdcUnits(800n)));
      await mine(f.usdc.approve(f.poolAddress, usdcUnits(101n)));
      await assertReverts(f.pool.buy(101n), f.pool, "InsufficientReserves");

      // Sells at Year 5: buy 20 LAND first so the seller has something to sell.
      await mine(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await mine(f.pool.buy(20n));
      await mine(f.pool.advanceFiveYears());
      await assertReverts(f.pool.sell(0n), f.pool, "ZeroAmount");
      await assertReverts(f.pool.sell(20n), f.land, "ERC20InsufficientAllowance");

      await mine(f.land.connect(f.other).approve(f.poolAddress, 5n));
      await assertReverts(f.pool.connect(f.other).sell(5n), f.land, "ERC20InsufficientBalance");

      // Drain the pool's mock USDC so it cannot pay for a sale.
      await mine(f.pool.requestUsdc(await f.usdc.balanceOf(f.poolAddress)));
      await mine(f.land.approve(f.poolAddress, 20n));
      await assertReverts(f.pool.sell(1n), f.pool, "InsufficientReserves");
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const failing: Array<() => Promise<unknown>> = [
        () => f.pool.buy(0n),
        () => f.pool.buy(10n),
        () => f.pool.connect(f.other).buy(10n),
        () => f.pool.buy(101n),
        () => f.pool.sell(1n),
      ];
      const before = await snapshot(f);
      for (const attempt of failing) await assert.rejects(attempt());
      assert.deepEqual(await snapshot(f), before);

      // Same checks at Year 5, with a seller holding LAND but no approval and an empty-handed one.
      await mine(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await mine(f.pool.buy(20n));
      await mine(f.pool.advanceFiveYears());
      await mine(f.land.connect(f.other).approve(f.poolAddress, 5n));
      const failingAtYear5: Array<() => Promise<unknown>> = [
        () => f.pool.sell(0n),
        () => f.pool.sell(20n),
        () => f.pool.connect(f.other).sell(5n),
        () => f.pool.buy(1n),
      ];
      const beforeYear5 = await snapshot(f);
      for (const attempt of failingAtYear5) await assert.rejects(attempt());
      assert.deepEqual(await snapshot(f), beforeYear5);

      // A sale the pool cannot afford changes nothing either.
      await mine(f.pool.requestUsdc(await f.usdc.balanceOf(f.poolAddress)));
      await mine(f.land.approve(f.poolAddress, 20n));
      const beforeShort = await snapshot(f);
      await assertReverts(f.pool.sell(20n), f.pool, "InsufficientReserves");
      assert.deepEqual(await snapshot(f), beforeShort);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFixture(deployFundedFixture, async (f) => {
      const before = await snapshot(f);

      await assertReverts(f.pool.connect(f.other).advanceFiveYears(), f.pool, "NotAdmin");
      assert.equal(await f.pool.currentYear(), 0n);

      await mine(f.pool.advanceFiveYears());
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * 10n ** 6n);
      assert.deepEqual(await snapshot(f), before);

      await assertReverts(f.pool.advanceFiveYears(), f.pool, "WrongYear");
      assert.equal(await f.pool.currentYear(), 5n);
      assert.deepEqual(await snapshot(f), before);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      await assertReverts(f.pool.buy(1n), f.pool, "NotInitialized");
      await assertReverts(f.pool.sell(1n), f.pool, "NotInitialized");
      await assertReverts(f.pool.advanceFiveYears(), f.pool, "NotInitialized");
      assert.equal(await f.pool.currentYear(), 0n);
    });

    await withFixture(deployFundedFixture, async (f) => {
      await mine(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await mine(f.pool.buy(20n));
      await mine(f.land.approve(f.poolAddress, 20n));
      await assertReverts(f.pool.sell(20n), f.pool, "WrongYear");
      await assertBalances(f, [80n, 20n], [920n, 80n]);

      await mine(f.pool.advanceFiveYears());
      await mine(f.usdc.approve(f.poolAddress, usdcUnits(5n)));
      await assertReverts(f.pool.buy(1n), f.pool, "WrongYear");
      await assertBalances(f, [80n, 20n], [920n, 80n]);
    });
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    await withFixture(deployEmptyFixture, async (f) => {
      // Follows the assignment's expected-flow table row by row.
      await mine(f.pool.initializeLiquidity());
      await assertBalances(f, [0n, 0n], [1_000n, 100n]);

      await mine(f.pool.requestUsdc(usdcUnits(100n)));
      await assertBalances(f, [100n, 0n], [900n, 100n]);

      await mine(f.usdc.approve(f.poolAddress, usdcUnits(20n)));
      await mine(f.pool.buy(20n));
      await assertBalances(f, [80n, 20n], [920n, 80n]);

      await mine(f.pool.advanceFiveYears());
      await assertBalances(f, [80n, 20n], [920n, 80n]);

      const payout = 20n * (await f.pool.pricePerLand());
      assert.equal(payout, usdcUnits(100n));
      await mine(f.land.approve(f.poolAddress, 20n));
      await mine(f.pool.sell(20n));
      await assertBalances(f, [180n, 0n], [820n, 100n]);

      assert.equal(await f.land.allowance(f.admin.address, f.poolAddress), 0n);
      assert.deepEqual((await snapshot(f)).totalSupply, [usdcUnits(1_000n), 100n]);
    });
  });
});
