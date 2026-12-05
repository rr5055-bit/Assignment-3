import { describe, it } from "node:test";
import { network } from "hardhat";
import assert from "node:assert/strict";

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

  const USDC = 10n ** 6n;

  type Fixture = Awaited<ReturnType<typeof deployEmptyFixture>>;

  async function withFixture(
    deploy: typeof deployEmptyFixture,
    run: (f: Fixture) => Promise<void>
  ) {
    const f = await deploy();
    try {
      await run(f);
    } finally {
      await f.connection.close();
    }
  }

  async function balances(f: Fixture) {
    return [
      await f.usdc.balanceOf(f.admin.address),
      await f.land.balanceOf(f.admin.address),
      await f.usdc.balanceOf(f.poolAddress),
      await f.land.balanceOf(f.poolAddress),
    ];
  }

  async function rejectTx(
    action: () => Promise<{ wait(): Promise<unknown> }>
  ) {
    await assert.rejects(async () => {
      await (await action()).wait();
    });
  }

  describe("LandPool tests", () => {

    // Test 1
    it("starts with zero supplies, zero balances, Year 0, correct decimals and no initialized liquidity", async () =>
      withFixture(deployEmptyFixture, async (f) => {
        assert.equal(await f.usdc.totalSupply(), 0n);
        assert.equal(await f.land.totalSupply(), 0n);
        assert.deepEqual(await balances(f), [0n, 0n, 0n, 0n]);
        assert.equal(await f.pool.currentYear(), 0n);
        assert.equal(await f.usdc.decimals(), 6n);
        assert.equal(await f.land.decimals(), 0n);
        assert.equal(await f.pool.liquidityInitialized(), false);
        assert.equal(await f.pool.pricePerLand(), USDC);
      }));

    // Test 2
    it("validates constructor addresses and pool binding permissions", async () =>
      withFixture(deployEmptyFixture, async (f) => {
        const zero = f.ethers.ZeroAddress;
        const u = await f.usdc.getAddress();
        const l = await f.land.getAddress();

        for (const name of ["MockUSDC", "LandToken"]) {
          await assert.rejects(async () => {
            const token = await f.ethers.deployContract(name, [zero]);
            await token.waitForDeployment();
          });

          const token = await f.ethers.deployContract(
            name, [f.admin.address]
          );
          await token.waitForDeployment();

          await rejectTx(() =>
            token.connect(f.other).setPool(f.poolAddress)
          );
          await rejectTx(() => token.setPool(zero));
          await rejectTx(() => token.setPool(f.other.address));

          await (await token.setPool(f.poolAddress)).wait();
          assert.equal(await token.pool(), f.poolAddress);

          await rejectTx(() => token.setPool(f.poolAddress));
        }

        for (const args of [
          [zero, l, f.admin.address],
          [u, zero, f.admin.address],
          [u, l, zero],
          [u, u, f.admin.address],
        ]) {
          await assert.rejects(async () => {
            const pool = await f.ethers.deployContract(
              "LandPool", args
            );
            await pool.waitForDeployment();
          });
        }
      }));

    // Test 3
    it("only the configured pool can mint each fixed supply once", async () =>
      withFixture(deployEmptyFixture, async (f) => {
        for (const token of [f.usdc, f.land]) {
          await rejectTx(() => token.mintInitialSupply());
          await rejectTx(() =>
            token.connect(f.other).mintInitialSupply()
          );
        }

        await (await f.pool.initializeLiquidity()).wait();

        assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
        assert.equal(await f.land.totalSupply(), 100n);
        assert.equal(await f.usdc.supplyMinted(), true);
        assert.equal(await f.land.supplyMinted(), true);

        const provider = f.ethers.provider;

        await provider.send("hardhat_impersonateAccount", [
          f.poolAddress
        ]);

        try {
          await provider.send("hardhat_setBalance", [
            f.poolAddress, "0xDE0B6B3A7640000"
          ]);

          const poolSigner = await f.ethers.getSigner(
            f.poolAddress
          );

          await rejectTx(() =>
            f.usdc.connect(poolSigner).mintInitialSupply()
          );
          await rejectTx(() =>
            f.land.connect(poolSigner).mintInitialSupply()
          );
        } finally {
          await provider.send("hardhat_stopImpersonatingAccount", [
            f.poolAddress
          ]);
        }

        assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
        assert.equal(await f.land.totalSupply(), 100n);
      }));

    // Test 4
    it("only admin initializes liquidity once", async () =>
      withFixture(deployEmptyFixture, async (f) => {
        await rejectTx(() =>
          f.pool.connect(f.other).initializeLiquidity()
        );

        await (await f.pool.initializeLiquidity()).wait();

        assert.equal(await f.pool.liquidityInitialized(), true);
        assert.deepEqual(await balances(f), [
          0n, 0n, 1000n * USDC, 100n
        ]);

        await rejectTx(() => f.pool.initializeLiquidity());
      }));

    // Test 5
    it("rolls back both supplies and initialization flag if either mint fails", async () =>
      withFixture(deployEmptyFixture, async (f) => {
        for (const bindUsdc of [true, false]) {
          const u = await f.ethers.deployContract(
            "MockUSDC", [f.admin.address]
          );
          const l = await f.ethers.deployContract(
            "LandToken", [f.admin.address]
          );

          await u.waitForDeployment();
          await l.waitForDeployment();

          const p = await f.ethers.deployContract("LandPool", [
            await u.getAddress(),
            await l.getAddress(),
            f.admin.address
          ]);
          await p.waitForDeployment();

          const address = await p.getAddress();

          // Leave one token unconfigured to force mint failure.
          if (bindUsdc) {
            await (await u.setPool(address)).wait();
          } else {
            await (await l.setPool(address)).wait();
          }

          await rejectTx(() => p.initializeLiquidity());

          assert.equal(await u.totalSupply(), 0n);
          assert.equal(await l.totalSupply(), 0n);
          assert.equal(await u.supplyMinted(), false);
          assert.equal(await l.supplyMinted(), false);
          assert.equal(await p.liquidityInitialized(), false);
        }
      }));

    // Test 6
    it("requesting 100 USDC transfers reserves without minting", async () =>
      withFixture(deployFundedFixture, async (f) => {
        assert.deepEqual(await balances(f), [
          100n * USDC, 0n, 900n * USDC, 100n
        ]);
        assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
        assert.equal(await f.land.totalSupply(), 100n);
      }));

    // Test 7
    it("requests transfer exact base units and work in either year", async () =>
      withFixture(deployFundedFixture, async (f) => {
        await (await f.pool.requestUsdc(1n)).wait();

        assert.deepEqual(await balances(f), [
          100n * USDC + 1n, 0n,
          900n * USDC - 1n, 100n
        ]);

        await (await f.pool.requestUsdc(2n)).wait();
        await (await f.pool.advanceFiveYears()).wait();
        await (await f.pool.requestUsdc(10n * USDC)).wait();

        assert.deepEqual(await balances(f), [
          110n * USDC + 3n, 0n,
          890n * USDC - 3n, 100n
        ]);
      }));

    // Test 8
    it("rejects invalid and unauthorized requests", async () =>
      withFixture(deployEmptyFixture, async (f) => {
        await rejectTx(() => f.pool.requestUsdc(USDC));

        await (await f.pool.initializeLiquidity()).wait();

        const before = await balances(f);

        await rejectTx(() => f.pool.requestUsdc(0n));
        await rejectTx(() => f.pool.requestUsdc(1001n * USDC));
        await rejectTx(() =>
          f.pool.connect(f.other).requestUsdc(USDC)
        );

        assert.deepEqual(await balances(f), before);
      }));

    // Test 9
    it("allows requesting exactly the available reserve", async () =>
      withFixture(deployFundedFixture, async (f) => {
        await (await f.pool.requestUsdc(900n * USDC)).wait();

        const expected = [1000n * USDC, 0n, 0n, 100n];

        assert.deepEqual(await balances(f), expected);

        await rejectTx(() => f.pool.requestUsdc(1n));

        assert.deepEqual(await balances(f), expected);
      }));

    // Test 10
    it("buys 20 LAND after approving 20 USDC", async () =>
      withFixture(deployFundedFixture, async (f) => {
        await (await f.usdc.approve(
          f.poolAddress, 20n * USDC
        )).wait();

        await (await f.pool.buy(20n)).wait();

        assert.deepEqual(await balances(f), [
          80n * USDC, 20n, 920n * USDC, 80n
        ]);
      }));

    // Test 11
    it("rejects zero trades, insufficient approvals, balances and reserves", async () =>
      withFixture(deployFundedFixture, async (f) => {
        await rejectTx(() => f.pool.buy(0n));
        await rejectTx(() => f.pool.buy(20n));

        // Other wallet has approval but no USDC.
        await (await f.usdc.connect(f.other).approve(
          f.poolAddress, USDC
        )).wait();
        await rejectTx(() =>
          f.pool.connect(f.other).buy(1n)
        );

        // Enough USDC, but insufficient LAND reserves.
        await (await f.pool.requestUsdc(10n * USDC)).wait();
        await (await f.usdc.approve(
          f.poolAddress, 110n * USDC
        )).wait();
        await rejectTx(() => f.pool.buy(101n));

        await (await f.pool.buy(20n)).wait();
        await (await f.pool.advanceFiveYears()).wait();

        await rejectTx(() => f.pool.sell(0n));
        await rejectTx(() => f.pool.sell(20n));

        // Insufficient wallet LAND balance.
        await (await f.land.approve(f.poolAddress, 21n)).wait();
        await rejectTx(() => f.pool.sell(21n));

        // Insufficient pool USDC reserves.
        const reserve = await f.usdc.balanceOf(f.poolAddress);
        await (await f.pool.requestUsdc(reserve)).wait();
        await rejectTx(() => f.pool.sell(20n));
      }));

    // Test 12
    it("failed buys and sells leave token balances unchanged", async () =>
      withFixture(deployFundedFixture, async (f) => {
        const snapshot = async () => [
          ...await balances(f),
          await f.usdc.balanceOf(f.other.address),
          await f.land.balanceOf(f.other.address)
        ];

        const beforeBuy = await snapshot();

        await rejectTx(() => f.pool.buy(20n));
        assert.deepEqual(await snapshot(), beforeBuy);

        await (await f.usdc.approve(
          f.poolAddress, 20n * USDC
        )).wait();
        await (await f.pool.buy(20n)).wait();
        await (await f.pool.advanceFiveYears()).wait();

        const beforeSell = await snapshot();

        await rejectTx(() => f.pool.sell(20n));
        assert.deepEqual(await snapshot(), beforeSell);

        await (await f.land.approve(f.poolAddress, 20n)).wait();

        const reserve = await f.usdc.balanceOf(f.poolAddress);
        await (await f.pool.requestUsdc(reserve)).wait();

        const beforeFailedSale = await snapshot();

        await rejectTx(() => f.pool.sell(20n));
        assert.deepEqual(await snapshot(), beforeFailedSale);
      }));

    // Test 13
    it("only admin advances once and token balances remain unchanged", async () =>
      withFixture(deployFundedFixture, async (f) => {
        const before = await balances(f);

        await rejectTx(() =>
          f.pool.connect(f.other).advanceFiveYears()
        );

        assert.equal(await f.pool.currentYear(), 0n);

        await (await f.pool.advanceFiveYears()).wait();

        assert.equal(await f.pool.currentYear(), 5n);
        assert.equal(await f.pool.pricePerLand(), 5n * USDC);

        await rejectTx(() => f.pool.advanceFiveYears());

        assert.deepEqual(await balances(f), before);
      }));

    // Test 14
    it("rejects trades in incorrect years and before initialization", async () =>
      withFixture(deployEmptyFixture, async (f) => {
        await rejectTx(() => f.pool.buy(1n));
        await rejectTx(() => f.pool.sell(1n));
        await rejectTx(() => f.pool.advanceFiveYears());

        await (await f.pool.initializeLiquidity()).wait();

        await rejectTx(() => f.pool.sell(1n));

        await (await f.pool.advanceFiveYears()).wait();

        await rejectTx(() => f.pool.buy(1n));
      }));

    // Test 15
    it("sells 20 LAND and produces the expected final balances", async () =>
      withFixture(deployFundedFixture, async (f) => {
        await (await f.usdc.approve(
          f.poolAddress, 20n * USDC
        )).wait();

        await (await f.pool.buy(20n)).wait();
        await (await f.pool.advanceFiveYears()).wait();

        await (await f.land.approve(
          f.poolAddress, 20n
        )).wait();

        await (await f.pool.sell(20n)).wait();

        assert.deepEqual(await balances(f), [
          180n * USDC, 0n, 820n * USDC, 100n
        ]);

        assert.equal(await f.usdc.totalSupply(), 1000n * USDC);
        assert.equal(await f.land.totalSupply(), 100n);
      }));
  });
