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

const USDC = 1_000_000n;

async function getBalances(
  fixture: Awaited<ReturnType<typeof deployEmptyFixture>>
) {
  const { usdc, land, admin, poolAddress } = fixture;

  return [
    await usdc.balanceOf(admin.address),
    await land.balanceOf(admin.address),
    await usdc.balanceOf(poolAddress),
    await land.balanceOf(poolAddress)
  ];
}

async function buyTwentyLand(
  fixture: Awaited<ReturnType<typeof deployEmptyFixture>>
) {
  const { usdc, pool, poolAddress } = fixture;

  await (await usdc.approve(poolAddress, 20n * USDC)).wait();
  await (await pool.buy(20n)).wait();
}

describe("LandPool", () => {
  // TODO(student): replace each it.todo with an async test and real assertions.
  // Use node:assert/strict; assert.rejects for reverts; use bigint balances.
  it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () => {
    const fixture = await deployEmptyFixture();
    const { connection, usdc, land, pool } = fixture;

    try {
      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);

      assert.deepEqual(await getBalances(fixture), [
        0n, 0n, 0n, 0n
      ]);

      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.pricePerLand(), USDC);
      assert.equal(await usdc.decimals(), 6n);
      assert.equal(await land.decimals(), 0n);
      assert.equal(await pool.liquidityInitialized(), false);
      assert.equal(await usdc.supplyMinted(), false);
      assert.equal(await land.supplyMinted(), false);
    } finally {
      await connection.close();
    }
  });

  it("validates constructor addresses; only admin can bind each token to a nonzero pool contract, once", async () => {
    const fixture = await deployEmptyFixture();
    const {
      connection, ethers, admin, other,
      usdc, land, poolAddress
    } = fixture;

    try {
      const zero = ethers.ZeroAddress;
      const usdcAddress = await usdc.getAddress();
      const landAddress = await land.getAddress();

      await assert.rejects(async () =>
        ethers.deployContract("MockUSDC", [zero])
      );

      await assert.rejects(async () =>
        ethers.deployContract("LandToken", [zero])
      );

      await assert.rejects(async () =>
        ethers.deployContract("LandPool", [
          zero, landAddress, admin.address
        ])
      );

      await assert.rejects(async () =>
        ethers.deployContract("LandPool", [
          usdcAddress, zero, admin.address
        ])
      );

      await assert.rejects(async () =>
        ethers.deployContract("LandPool", [
          usdcAddress, landAddress, zero
        ])
      );

      await assert.rejects(async () =>
        ethers.deployContract("LandPool", [
          usdcAddress, usdcAddress, admin.address
        ])
      );

      const newUsdc = await ethers.deployContract("MockUSDC", [admin.address]);
      const newLand = await ethers.deployContract("LandToken", [admin.address]);

      await Promise.all([
        newUsdc.waitForDeployment(),
        newLand.waitForDeployment()
      ]);

      for (const token of [newUsdc, newLand]) {
        await assert.rejects(async () =>
          token.connect(other).setPool(poolAddress)
        );

        await assert.rejects(async () =>
          token.setPool(zero)
        );

        await assert.rejects(async () =>
          token.setPool(other.address)
        );

        assert.equal(await token.pool(), zero);

        await (await token.setPool(poolAddress)).wait();

        assert.equal(await token.pool(), poolAddress);

        await assert.rejects(async () =>
          token.setPool(poolAddress)
        );

        assert.equal(await token.pool(), poolAddress);
      }
    } finally {
      await connection.close();
    }
  });

  it("only the configured pool can mint each fixed supply once; arbitrary callers cannot mint", async () => {
    const fixture = await deployEmptyFixture();
    const {
      connection, ethers, usdc, land,
      pool, other, poolAddress
    } = fixture;

    try {
      await assert.rejects(async () =>
        usdc.mintInitialSupply()
      );

      await assert.rejects(async () =>
        land.mintInitialSupply()
      );

      await assert.rejects(async () =>
        usdc.connect(other).mintInitialSupply()
      );

      await assert.rejects(async () =>
        land.connect(other).mintInitialSupply()
      );

      assert.equal(await usdc.totalSupply(), 0n);
      assert.equal(await land.totalSupply(), 0n);

      await (await pool.initializeLiquidity()).wait();

      assert.equal(await usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await land.totalSupply(), 100n);
      assert.equal(await usdc.supplyMinted(), true);
      assert.equal(await land.supplyMinted(), true);

      await ethers.provider.send("hardhat_impersonateAccount", [
        poolAddress
      ]);

      try {
        await ethers.provider.send("hardhat_setBalance", [
          poolAddress,
          "0xDE0B6B3A7640000"
        ]);

        const poolSigner = await ethers.getSigner(poolAddress);

        await assert.rejects(async () =>
          usdc.connect(poolSigner).mintInitialSupply(),
          /Supply already minted/
        );

        await assert.rejects(async () =>
          land.connect(poolSigner).mintInitialSupply(),
          /Supply already minted/
        );
      } finally {
        await ethers.provider.send("hardhat_stopImpersonatingAccount", [
          poolAddress
        ]);
      }

      assert.equal(await usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await land.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("only admin initializes once: pool gets 1,000 USDC and 100 LAND; wallet stays empty", async () => {
    const fixture = await deployEmptyFixture();
    const { connection, other, pool, usdc, land } = fixture;

    try {
      await assert.rejects(async () =>
        pool.connect(other).initializeLiquidity()
      );

      assert.equal(await pool.liquidityInitialized(), false);

      await (await pool.initializeLiquidity()).wait();

      assert.equal(await pool.liquidityInitialized(), true);
      assert.equal(await usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await land.totalSupply(), 100n);

      assert.deepEqual(await getBalances(fixture), [
        0n, 0n, 1_000n * USDC, 100n
      ]);

      await assert.rejects(async () =>
        pool.initializeLiquidity()
      );

      assert.deepEqual(await getBalances(fixture), [
        0n, 0n, 1_000n * USDC, 100n
      ]);
    } finally {
      await connection.close();
    }
  });

  it("if either initial mint fails, both supplies and liquidityInitialized roll back", async () => {
    const connection = await network.connect();
    const { ethers } = connection;

    try {
      const [admin] = await ethers.getSigners();

      for (const bindUsdc of [true, false]) {
        const usdc = await ethers.deployContract("MockUSDC", [admin.address]);
        const land = await ethers.deployContract("LandToken", [admin.address]);

        await Promise.all([
          usdc.waitForDeployment(),
          land.waitForDeployment()
        ]);

        const pool = await ethers.deployContract("LandPool", [
          await usdc.getAddress(),
          await land.getAddress(),
          admin.address
        ]);

        await pool.waitForDeployment();
        const poolAddress = await pool.getAddress();

        if (bindUsdc) {
          await (await usdc.setPool(poolAddress)).wait();
        } else {
          await (await land.setPool(poolAddress)).wait();
        }

        await assert.rejects(async () =>
          pool.initializeLiquidity()
        );

        assert.equal(await usdc.totalSupply(), 0n);
        assert.equal(await land.totalSupply(), 0n);
        assert.equal(await usdc.balanceOf(poolAddress), 0n);
        assert.equal(await land.balanceOf(poolAddress), 0n);
        assert.equal(await usdc.supplyMinted(), false);
        assert.equal(await land.supplyMinted(), false);
        assert.equal(await pool.liquidityInitialized(), false);
      }
    } finally {
      await connection.close();
    }
  });

  it("requesting 100 USDC leaves wallet 100/0 and pool 900/100 without changing total supply", async () => {
    const fixture = await deployEmptyFixture();
    const { connection, pool, usdc, land } = fixture;

    try {
      await (await pool.initializeLiquidity()).wait();

      const supplyBefore = await usdc.totalSupply();

      await (await pool.requestUsdc(100n * USDC)).wait();

      assert.deepEqual(await getBalances(fixture), [
        100n * USDC, 0n, 900n * USDC, 100n
      ]);

      assert.equal(await usdc.totalSupply(), supplyBefore);
      assert.equal(await land.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("requests transfer exactly the input, including 0.000001 USDC; repeat requests work in either year", async () => {
    const fixture = await deployFundedFixture();
    const { connection, pool, usdc } = fixture;

    try {
      await (await pool.requestUsdc(1n)).wait();

      assert.deepEqual(await getBalances(fixture), [
        100n * USDC + 1n,
        0n,
        900n * USDC - 1n,
        100n
      ]);

      await (await pool.requestUsdc(10n * USDC)).wait();

      assert.deepEqual(await getBalances(fixture), [
        110n * USDC + 1n,
        0n,
        890n * USDC - 1n,
        100n
      ]);

      await (await pool.advanceFiveYears()).wait();
      await (await pool.requestUsdc(5n * USDC)).wait();

      assert.deepEqual(await getBalances(fixture), [
        115n * USDC + 1n,
        0n,
        885n * USDC - 1n,
        100n
      ]);

      assert.equal(await usdc.totalSupply(), 1_000n * USDC);
    } finally {
      await connection.close();
    }
  });

  it("rejects zero/excess reserve requests, non-admin requests, and requests before initialization", async () => {
    const fixture = await deployEmptyFixture();
    const { connection, pool, other } = fixture;

    try {
      await assert.rejects(async () =>
        pool.requestUsdc(USDC)
      );

      await (await pool.initializeLiquidity()).wait();

      const before = await getBalances(fixture);

      await assert.rejects(async () =>
        pool.requestUsdc(0n)
      );

      await assert.rejects(async () =>
        pool.requestUsdc(1_000n * USDC + 1n)
      );

      await assert.rejects(async () =>
        pool.connect(other).requestUsdc(USDC)
      );

      assert.deepEqual(await getBalances(fixture), before);
    } finally {
      await connection.close();
    }
  });

  it("allows requesting exactly the available reserve; a later request fails without changing balances", async () => {
    const fixture = await deployFundedFixture();
    const { connection, pool, usdc, poolAddress } = fixture;

    try {
      const reserve = await usdc.balanceOf(poolAddress);

      await (await pool.requestUsdc(reserve)).wait();

      const expected = [
        1_000n * USDC, 0n, 0n, 100n
      ];

      assert.deepEqual(await getBalances(fixture), expected);

      await assert.rejects(async () =>
        pool.requestUsdc(1n)
      );

      assert.deepEqual(await getBalances(fixture), expected);
    } finally {
      await connection.close();
    }
  });

  it("buys 20 LAND after approving 20 * 10**6 USDC; asserts all four balances", async () => {
    const fixture = await deployFundedFixture();
    const { connection, pool, usdc, land } = fixture;

    try {
      assert.equal(await pool.pricePerLand(), USDC);

      await buyTwentyLand(fixture);

      assert.deepEqual(await getBalances(fixture), [
        80n * USDC, 20n, 920n * USDC, 80n
      ]);

      assert.equal(await usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await land.totalSupply(), 100n);
    } finally {
      await connection.close();
    }
  });

  it("rejects zero trades, insufficient approvals, insufficient wallet balances and pool reserves", async () => {
    const fixture = await deployFundedFixture();
    const {
      connection, pool, usdc, land,
      other, poolAddress
    } = fixture;

    try {
      await assert.rejects(async () =>
        pool.buy(0n)
      );

      await assert.rejects(async () =>
        pool.buy(20n)
      );

      await (await usdc.approve(poolAddress, 20n * USDC)).wait();

      await assert.rejects(async () =>
        pool.buy(21n)
      );

      await (
        await usdc.connect(other).approve(poolAddress, USDC)
      ).wait();

      await assert.rejects(async () =>
        pool.connect(other).buy(1n)
      );

      await (await pool.requestUsdc(100n * USDC)).wait();
      await (await usdc.approve(poolAddress, 101n * USDC)).wait();

      await assert.rejects(async () =>
        pool.buy(101n)
      );

      await buyTwentyLand(fixture);
      await (await pool.advanceFiveYears()).wait();

      await assert.rejects(async () =>
        pool.sell(0n)
      );

      await assert.rejects(async () =>
        pool.sell(20n)
      );

      await (await land.approve(poolAddress, 19n)).wait();

      await assert.rejects(async () =>
        pool.sell(20n)
      );

      await (await land.approve(poolAddress, 21n)).wait();

      await assert.rejects(async () =>
        pool.sell(21n)
      );

      const reserve = await usdc.balanceOf(poolAddress);

      await (await pool.requestUsdc(reserve)).wait();

      await assert.rejects(async () =>
        pool.sell(20n)
      );
    } finally {
      await connection.close();
    }
  });

  it("failed buys AND sells leave every wallet/pool token balance unchanged", async () => {
    const fixture = await deployFundedFixture();
    const {
      connection, pool, usdc, land, poolAddress
    } = fixture;

    try {
      const beforeBuy = await getBalances(fixture);

      await assert.rejects(async () =>
        pool.buy(20n)
      );

      assert.deepEqual(await getBalances(fixture), beforeBuy);

      await (await usdc.approve(poolAddress, 20n * USDC)).wait();

      await assert.rejects(async () =>
        pool.buy(21n)
      );

      assert.deepEqual(await getBalances(fixture), beforeBuy);

      await (await pool.buy(20n)).wait();
      await (await pool.advanceFiveYears()).wait();

      const beforeSell = await getBalances(fixture);

      await assert.rejects(async () =>
        pool.sell(20n)
      );

      assert.deepEqual(await getBalances(fixture), beforeSell);

      await (await land.approve(poolAddress, 20n)).wait();

      const reserve = await usdc.balanceOf(poolAddress);

      await (await pool.requestUsdc(reserve)).wait();

      const beforeReserveFailure = await getBalances(fixture);

      await assert.rejects(async () =>
        pool.sell(20n)
      );

      assert.deepEqual(
        await getBalances(fixture),
        beforeReserveFailure
      );
    } finally {
      await connection.close();
    }
  });

  it("only admin advances once: year 5 and price 5 * 10**6; token balances unchanged", async () => {
    const fixture = await deployFundedFixture();
    const { connection, pool, other } = fixture;

    try {
      await buyTwentyLand(fixture);

      const before = await getBalances(fixture);

      await assert.rejects(async () =>
        pool.connect(other).advanceFiveYears()
      );

      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.pricePerLand(), USDC);

      await (await pool.advanceFiveYears()).wait();

      assert.equal(await pool.currentYear(), 5n);
      assert.equal(await pool.pricePerLand(), 5n * USDC);

      assert.deepEqual(await getBalances(fixture), before);

      await assert.rejects(async () =>
        pool.advanceFiveYears()
      );

      assert.equal(await pool.currentYear(), 5n);
      assert.deepEqual(await getBalances(fixture), before);
    } finally {
      await connection.close();
    }
  });

  it("rejects selling at Year 0, buying at Year 5, and all trades/advancement before initialization", async () => {
    const fixture = await deployEmptyFixture();
    const {
      connection, pool, usdc, land, poolAddress
    } = fixture;

    try {
      await assert.rejects(async () =>
        pool.buy(1n)
      );

      await assert.rejects(async () =>
        pool.sell(1n)
      );

      await assert.rejects(async () =>
        pool.advanceFiveYears()
      );

      assert.equal(await pool.currentYear(), 0n);
      assert.equal(await pool.liquidityInitialized(), false);

      await (await pool.initializeLiquidity()).wait();
      await (await pool.requestUsdc(100n * USDC)).wait();

      await buyTwentyLand(fixture);
      await (await land.approve(poolAddress, 20n)).wait();

      const before = await getBalances(fixture);

      await assert.rejects(async () =>
        pool.sell(20n)
      );

      assert.deepEqual(await getBalances(fixture), before);

      await (await pool.advanceFiveYears()).wait();
      await (await usdc.approve(poolAddress, USDC)).wait();

      await assert.rejects(async () =>
        pool.buy(1n)
      );

      assert.deepEqual(await getBalances(fixture), before);
    } finally {
      await connection.close();
    }
  });

  it("sells 20 LAND after approval: wallet 180 USDC/0 LAND; pool 820 USDC/100 LAND", async () => {
    const fixture = await deployFundedFixture();
    const {
      connection, pool, usdc, land, poolAddress
    } = fixture;

    try {
      await buyTwentyLand(fixture);
      await (await pool.advanceFiveYears()).wait();

      assert.equal(await pool.pricePerLand(), 5n * USDC);

      await (await land.approve(poolAddress, 20n)).wait();
      await (await pool.sell(20n)).wait();

      assert.deepEqual(await getBalances(fixture), [
        180n * USDC, 0n, 820n * USDC, 100n
      ]);

      assert.equal(await usdc.totalSupply(), 1_000n * USDC);
      assert.equal(await land.totalSupply(), 100n);
      assert.equal(await pool.currentYear(), 5n);
    } finally {
      await connection.close();
    }
  });
});
