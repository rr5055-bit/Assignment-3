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

type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

const USDC = (whole: bigint | number) => BigInt(whole) * 1_000_000n; // whole mock USDC -> base units
const LAND = (whole: bigint | number) => BigInt(whole); // LAND has 0 decimals

async function withFixture(kind: "empty" | "funded", body: (f: Fixture) => Promise<void>) {
  const f = kind === "empty" ? await deployEmptyFixture() : await deployFundedFixture();
  try {
    await body(f);
  } finally {
    await f.connection.close();
  }
}

// Collects every custom error the three contracts can raise, so revert data can be
// decoded even when it bubbles up from a token through the pool.
function errorDecoder(ethers: Fixture["ethers"], contracts: any[]) {
  const seen = new Map<string, any>();
  for (const c of contracts) {
    for (const fragment of c.interface.fragments) {
      if (fragment.type === "error") seen.set(fragment.format("sighash"), fragment);
    }
  }
  return new ethers.Interface([...seen.values()]);
}

function findRevertData(error: any): string | undefined {
  for (const candidate of [error?.data, error?.data?.data, error?.error?.data, error?.info?.error?.data, error?.cause?.data]) {
    if (typeof candidate === "string" && candidate.startsWith("0x") && candidate.length >= 10) return candidate;
  }
  return undefined;
}

// Asserts the promise reverts with the named custom error.
async function expectRevert(f: Fixture, promise: Promise<unknown>, errorName: string) {
  const decoder = errorDecoder(f.ethers, [f.usdc, f.land, f.pool]);
  await assert.rejects(promise, (error: any) => {
    const names: string[] = [];
    if (error?.revert?.name) names.push(error.revert.name);
    const data = findRevertData(error);
    if (data) {
      try {
        const parsed = decoder.parseError(data);
        if (parsed) names.push(parsed.name);
      } catch {}
    }
    const text = `${error?.message ?? ""} ${error?.shortMessage ?? ""} ${names.join(" ")}`;
    assert.ok(text.includes(errorName), `expected revert ${errorName}, got: ${text.slice(0, 300)}`);
    return true;
  });
}

async function balances(f: Fixture, who: string) {
  const [walletUsdc, walletLand, poolUsdc, poolLand] = await Promise.all([
    f.usdc.balanceOf(who), f.land.balanceOf(who), f.usdc.balanceOf(f.poolAddress), f.land.balanceOf(f.poolAddress),
  ]);
  return { walletUsdc, walletLand, poolUsdc, poolLand };
}

async function send(txPromise: Promise<any>) {
  return (await txPromise).wait();
}

// ---------- tests ----------

describe("LandPool assignment", () => {
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    await withFixture("empty", async (f) => {
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);
      assert.equal(await f.usdc.decimals(), 6n);
      assert.equal(await f.land.decimals(), 0n);
      assert.deepEqual(await balances(f, f.admin.address), { walletUsdc: 0n, walletLand: 0n, poolUsdc: 0n, poolLand: 0n });
      assert.equal(await f.pool.currentYear(), 0n);
      assert.equal(await f.pool.pricePerLand(), USDC(1));
      assert.equal(await f.pool.liquidityInitialized(), false);
      assert.equal(await f.usdc.supplyMinted(), false);
      assert.equal(await f.land.supplyMinted(), false);
      assert.equal(await f.pool.admin(), f.admin.address);
      assert.equal(await f.pool.usdc(), await f.usdc.getAddress());
      assert.equal(await f.pool.land(), await f.land.getAddress());
      assert.equal(await f.usdc.pool(), f.poolAddress);
      assert.equal(await f.land.pool(), f.poolAddress);
    });
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    await withFixture("empty", async (f) => {
      const { ethers, admin, other } = f;
      const zero = ethers.ZeroAddress;
      const usdcAddr = await f.usdc.getAddress();
      const landAddr = await f.land.getAddress();

      // Constructor validation.
      await expectRevert(f, ethers.deployContract("MockUSDC", [zero]), "InvalidAddress");
      await expectRevert(f, ethers.deployContract("LandToken", [zero]), "InvalidAddress");
      await expectRevert(f, ethers.deployContract("LandPool", [zero, landAddr, admin.address]), "InvalidAddress");
      await expectRevert(f, ethers.deployContract("LandPool", [usdcAddr, zero, admin.address]), "InvalidAddress");
      await expectRevert(f, ethers.deployContract("LandPool", [usdcAddr, landAddr, zero]), "InvalidAddress");
      await expectRevert(f, ethers.deployContract("LandPool", [usdcAddr, usdcAddr, admin.address]), "IdenticalTokens");

      // Fresh unbound tokens to exercise setPool.
      const usdc2: any = await ethers.deployContract("MockUSDC", [admin.address]);
      const land2: any = await ethers.deployContract("LandToken", [admin.address]);
      const pool2: any = await ethers.deployContract("LandPool", [await usdc2.getAddress(), await land2.getAddress(), admin.address]);
      const pool2Addr = await pool2.getAddress();

      for (const token of [usdc2, land2]) {
        assert.equal(await token.pool(), zero);
        await expectRevert(f, token.connect(other).setPool(pool2Addr), "NotAdmin");
        await expectRevert(f, token.setPool(zero), "InvalidAddress");
        await send(token.setPool(pool2Addr));
        assert.equal(await token.pool(), pool2Addr);
        await expectRevert(f, token.setPool(f.poolAddress), "PoolAlreadySet");
        assert.equal(await token.pool(), pool2Addr);
      }
    });
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    await withFixture("empty", async (f) => {
      const { ethers, admin, other } = f;
      for (const token of [f.usdc, f.land] as any[]) {
        await expectRevert(f, token.connect(admin).mintInitialSupply(), "NotPool");
        await expectRevert(f, token.connect(other).mintInitialSupply(), "NotPool");
      }
      assert.equal(await f.usdc.totalSupply(), 0n);
      assert.equal(await f.land.totalSupply(), 0n);

      // Act as the configured pool directly to prove the token-level once-only guard.
      await ethers.provider.send("hardhat_setBalance", [f.poolAddress, "0x56BC75E2D63100000"]); // 100 ETH for gas
      const poolSigner = await ethers.getImpersonatedSigner(f.poolAddress);
      const usdcAsPool: any = f.usdc.connect(poolSigner);
      const landAsPool: any = f.land.connect(poolSigner);

      await send(usdcAsPool.mintInitialSupply());
      await send(landAsPool.mintInitialSupply());
      assert.equal(await f.usdc.totalSupply(), USDC(1_000));
      assert.equal(await f.land.totalSupply(), LAND(100));
      assert.equal(await f.usdc.balanceOf(f.poolAddress), USDC(1_000));
      assert.equal(await f.land.balanceOf(f.poolAddress), LAND(100));
      assert.equal(await f.usdc.supplyMinted(), true);
      assert.equal(await f.land.supplyMinted(), true);

      await expectRevert(f, usdcAsPool.mintInitialSupply(), "AlreadyMinted");
      await expectRevert(f, landAsPool.mintInitialSupply(), "AlreadyMinted");
      assert.equal(await f.usdc.totalSupply(), USDC(1_000));
      assert.equal(await f.land.totalSupply(), LAND(100));
    });
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    await withFixture("empty", async (f) => {
      await expectRevert(f, (f.pool as any).connect(f.other).initializeLiquidity(), "NotAdmin");
      assert.equal(await f.pool.liquidityInitialized(), false);

      await send(f.pool.initializeLiquidity());
      assert.equal(await f.pool.liquidityInitialized(), true);
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: 0n, walletLand: 0n, poolUsdc: USDC(1_000), poolLand: LAND(100),
      });
      assert.equal(await f.usdc.totalSupply(), USDC(1_000));
      assert.equal(await f.land.totalSupply(), LAND(100));

      await expectRevert(f, f.pool.initializeLiquidity(), "AlreadyInitialized");
      assert.equal(await f.usdc.totalSupply(), USDC(1_000));
      assert.equal(await f.land.totalSupply(), LAND(100));
    });
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const connection = await network.connect();
    try {
      const { ethers } = connection;
      const [admin] = await ethers.getSigners();
      const usdc: any = await ethers.deployContract("MockUSDC", [admin.address]);
      const land: any = await ethers.deployContract("LandToken", [admin.address]);
      const pool: any = await ethers.deployContract("LandPool", [await usdc.getAddress(), await land.getAddress(), admin.address]);
      const poolAddress = await pool.getAddress();
      const f = { ethers, usdc, land, pool } as unknown as Fixture;

      // Only USDC is wired: the USDC mint succeeds, then the LAND mint reverts.
      await send(usdc.setPool(poolAddress));
      await expectRevert(f, pool.initializeLiquidity(), "NotPool");
      assert.equal(await usdc.totalSupply(), 0n, "USDC mint must roll back");
      assert.equal(await usdc.balanceOf(poolAddress), 0n);
      assert.equal(await usdc.supplyMinted(), false);
      assert.equal(await land.totalSupply(), 0n);
      assert.equal(await pool.liquidityInitialized(), false);

      // After fixing the wiring, initialization works exactly once.
      await send(land.setPool(poolAddress));
      await send(pool.initializeLiquidity());
      assert.equal(await usdc.balanceOf(poolAddress), USDC(1_000));
      assert.equal(await land.balanceOf(poolAddress), LAND(100));
      assert.equal(await pool.liquidityInitialized(), true);
    } finally {
      await connection.close();
    }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    await withFixture("funded", async (f) => {
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: USDC(100), walletLand: 0n, poolUsdc: USDC(900), poolLand: LAND(100),
      });
      assert.equal(await f.usdc.totalSupply(), USDC(1_000));
      assert.equal(await f.land.totalSupply(), LAND(100));
    });
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    await withFixture("funded", async (f) => {
      await send(f.pool.requestUsdc(1n)); // 0.000001 mock USDC
      let b = await balances(f, f.admin.address);
      assert.equal(b.walletUsdc, USDC(100) + 1n);
      assert.equal(b.poolUsdc, USDC(900) - 1n);

      await send(f.pool.requestUsdc(USDC(10)));
      b = await balances(f, f.admin.address);
      assert.equal(b.walletUsdc, USDC(110) + 1n);
      assert.equal(b.poolUsdc, USDC(890) - 1n);

      await send(f.pool.advanceFiveYears());
      await send(f.pool.requestUsdc(USDC(5)));
      b = await balances(f, f.admin.address);
      assert.equal(b.walletUsdc, USDC(115) + 1n);
      assert.equal(b.poolUsdc, USDC(885) - 1n);
      assert.equal(b.poolLand, LAND(100));
      assert.equal(await f.usdc.totalSupply(), USDC(1_000));
    });
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    await withFixture("empty", async (f) => {
      await expectRevert(f, f.pool.requestUsdc(USDC(1)), "NotInitialized");
    });
    await withFixture("funded", async (f) => {
      const before = await balances(f, f.admin.address);
      await expectRevert(f, f.pool.requestUsdc(0n), "ZeroAmount");
      await expectRevert(f, f.pool.requestUsdc(USDC(900) + 1n), "InsufficientReserve");
      await expectRevert(f, (f.pool as any).connect(f.other).requestUsdc(USDC(1)), "NotAdmin");
      assert.deepEqual(await balances(f, f.admin.address), before);
      assert.equal(await f.usdc.balanceOf(f.other.address), 0n);
    });
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    await withFixture("funded", async (f) => {
      await send(f.pool.requestUsdc(USDC(900)));
      const drained = await balances(f, f.admin.address);
      assert.deepEqual(drained, { walletUsdc: USDC(1_000), walletLand: 0n, poolUsdc: 0n, poolLand: LAND(100) });

      await expectRevert(f, f.pool.requestUsdc(1n), "InsufficientReserve");
      assert.deepEqual(await balances(f, f.admin.address), drained);
    });
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    await withFixture("funded", async (f) => {
      assert.equal(await f.pool.pricePerLand(), USDC(1));
      await send(f.usdc.approve(f.poolAddress, 20n * 10n ** 6n));
      await send(f.pool.buy(LAND(20)));
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: USDC(80), walletLand: LAND(20), poolUsdc: USDC(920), poolLand: LAND(80),
      });
      assert.equal(await f.usdc.allowance(f.admin.address, f.poolAddress), 0n);
    });
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    await withFixture("funded", async (f) => {
      const { pool, usdc, land, poolAddress, admin, other } = f as any;

      // Year 0 (buy side)
      await expectRevert(f, pool.buy(0n), "ZeroAmount");
      await send(usdc.approve(poolAddress, USDC(10)));
      await expectRevert(f, pool.buy(LAND(20)), "ERC20InsufficientAllowance");
      await send(usdc.connect(other).approve(poolAddress, USDC(20)));
      await expectRevert(f, pool.connect(other).buy(LAND(20)), "ERC20InsufficientBalance"); // other holds no USDC
      await send(pool.requestUsdc(USDC(1)));
      await send(usdc.approve(poolAddress, USDC(101)));
      await expectRevert(f, pool.buy(LAND(101)), "InsufficientReserve"); // pool holds only 100 LAND

      // Year 5 (sell side)
      await send(usdc.approve(poolAddress, USDC(20)));
      await send(pool.buy(LAND(20)));
      await send(pool.advanceFiveYears());
      await expectRevert(f, pool.sell(0n), "ZeroAmount");
      await send(land.approve(poolAddress, LAND(5)));
      await expectRevert(f, pool.sell(LAND(20)), "ERC20InsufficientAllowance");
      await send(land.approve(poolAddress, LAND(21)));
      await expectRevert(f, pool.sell(LAND(21)), "ERC20InsufficientBalance"); // wallet holds 20 LAND
      // Drain pool USDC so a 20 LAND sale (100 USDC) cannot be paid.
      const poolUsdc = await usdc.balanceOf(poolAddress);
      await send(pool.requestUsdc(poolUsdc - USDC(99)));
      await send(land.approve(poolAddress, LAND(20)));
      await expectRevert(f, pool.sell(LAND(20)), "InsufficientReserve");
      assert.equal(await land.balanceOf(admin.address), LAND(20));
    });
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    await withFixture("funded", async (f) => {
      const { pool, usdc, land, poolAddress, admin, other } = f as any;
      const snapshot = async () => ({
        admin: await balances(f, admin.address),
        other: { usdc: await usdc.balanceOf(other.address), land: await land.balanceOf(other.address) },
      });

      let before = await snapshot();
      await expectRevert(f, pool.buy(LAND(20)), "ERC20InsufficientAllowance"); // no approval
      await expectRevert(f, pool.sell(LAND(1)), "WrongYear");
      await expectRevert(f, pool.connect(other).buy(LAND(1)), "ERC20InsufficientAllowance");
      assert.deepEqual(await snapshot(), before);

      await send(usdc.approve(poolAddress, USDC(20)));
      await send(pool.buy(LAND(20)));
      await send(pool.advanceFiveYears());

      before = await snapshot();
      await expectRevert(f, pool.sell(LAND(20)), "ERC20InsufficientAllowance"); // no LAND approval
      await expectRevert(f, pool.buy(LAND(1)), "WrongYear");
      await send(land.approve(poolAddress, LAND(50)));
      await expectRevert(f, pool.sell(LAND(21)), "ERC20InsufficientBalance");
      await expectRevert(f, pool.connect(other).sell(LAND(1)), "ERC20InsufficientAllowance");
      assert.deepEqual(await snapshot(), before);
    });
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    await withFixture("funded", async (f) => {
      const before = await balances(f, f.admin.address);
      await expectRevert(f, (f.pool as any).connect(f.other).advanceFiveYears(), "NotAdmin");
      assert.equal(await f.pool.currentYear(), 0n);

      await send(f.pool.advanceFiveYears());
      assert.equal(await f.pool.currentYear(), 5n);
      assert.equal(await f.pool.pricePerLand(), 5n * 10n ** 6n);
      assert.deepEqual(await balances(f, f.admin.address), before);

      await expectRevert(f, f.pool.advanceFiveYears(), "WrongYear");
      assert.equal(await f.pool.currentYear(), 5n);
      assert.deepEqual(await balances(f, f.admin.address), before);
    });
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    await withFixture("empty", async (f) => {
      await expectRevert(f, f.pool.buy(LAND(1)), "NotInitialized");
      await expectRevert(f, f.pool.sell(LAND(1)), "NotInitialized");
      await expectRevert(f, f.pool.advanceFiveYears(), "NotInitialized");
      assert.equal(await f.pool.currentYear(), 0n);
    });
    await withFixture("funded", async (f) => {
      await expectRevert(f, f.pool.sell(LAND(1)), "WrongYear");
      await send(f.pool.advanceFiveYears());
      await send(f.usdc.approve(f.poolAddress, USDC(5)));
      await expectRevert(f, f.pool.buy(LAND(1)), "WrongYear");
    });
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    await withFixture("funded", async (f) => {
      await send(f.usdc.approve(f.poolAddress, USDC(20)));
      await send(f.pool.buy(LAND(20)));
      await send(f.pool.advanceFiveYears());
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: USDC(80), walletLand: LAND(20), poolUsdc: USDC(920), poolLand: LAND(80),
      });

      await send(f.land.approve(f.poolAddress, LAND(20)));
      await send(f.pool.sell(LAND(20)));
      assert.deepEqual(await balances(f, f.admin.address), {
        walletUsdc: USDC(180), walletLand: 0n, poolUsdc: USDC(820), poolLand: LAND(100),
      });
      assert.equal(await f.usdc.totalSupply(), USDC(1_000));
      assert.equal(await f.land.totalSupply(), LAND(100));
    });
  });
});
