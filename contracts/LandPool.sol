// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MockUSDC} from "./MockUSDC.sol";
import {LandToken} from "./LandToken.sol";

contract LandPool {
    using SafeERC20 for IERC20;

    IERC20 public immutable usdc;
    IERC20 public immutable land;
    address public immutable admin;
    uint256 public currentYear;
    bool public liquidityInitialized;

    error NotImplemented();

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        // TODO(student): reject zero addresses and identical token addresses.
        require(usdcAddress != address(0), "Invalid USDC address");
        require(landAddress != address(0), "Invalid LAND address");
        require(adminAddress != address(0), "Invalid admin address");
        require(usdcAddress != landAddress, "Identical token addresses");

        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external {
        // TODO(student): admin only, Year 0, exactly once. Call mintInitialSupply()
        // on BOTH configured tokens, creating 1,000 mock USDC and 100 LAND
        // directly in this pool. Set liquidityInitialized atomically.
        // If either mint fails, both token supplies and this flag must roll back.
        // Use the token contracts' typed interfaces for these calls.
        // revert NotImplemented();

        require(msg.sender == admin, "Admin only");
        require(currentYear == 0, "Year 0 only");
        require(!liquidityInitialized, "Already initialized");

        liquidityInitialized = true;

        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
    }

    function requestUsdc(uint256 usdcAmount) external {
        // TODO(student): admin only, after initialization, positive USDC BASE units.
        // Transfer exactly usdcAmount from reserves to msg.sender; never mint.
        // Reject requests above the available USDC balance without changing balances.
        // Repeat requests are allowed in either year, limited by remaining reserves.
        // revert NotImplemented();

        require(msg.sender == admin, "Admin only");
        require(liquidityInitialized, "Not initialized");
        require(usdcAmount > 0, "Invalid amount");
        require(usdc.balanceOf(address(this)) >= usdcAmount,
            "Insufficient USDC reserves");

        usdc.safeTransfer(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        // TODO(student): return 1 * 10**6 at Year 0, 5 * 10**6 at Year 5.
        // Return mock USDC BASE UNITS per whole LAND, never a floating value.
        // revert NotImplemented();
        return currentYear == 0 ? 1 * 10**6 : 5 * 10**6;
    }

    function buy(uint256 landAmount) external {
        // TODO(student): liquidity initialized, Year 0 only, positive quantity, enough LAND.
        // Payment = whole LAND quantity * pricePerLand() (USDC base units).
        // Take approved USDC from msg.sender and send LAND in ONE transaction.
        // Use SafeERC20; any failed leg must revert the entire swap.
        // revert NotImplemented();
        require(liquidityInitialized, "Not initialized");
        require(currentYear == 0, "Year 0 only");
        require(landAmount > 0, "Invalid amount");
        require(land.balanceOf(address(this)) >= landAmount,
            "Insufficient LAND reserves");

        uint256 payment = landAmount * pricePerLand();

        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
    }

    function advanceFiveYears() external {
        // TODO(student): admin only, liquidity initialized, Year 0 -> Year 5 exactly once.
        // Change only the phase; neither token should move.
        // revert NotImplemented();
        require(msg.sender == admin, "Admin only");
        require(liquidityInitialized, "Not initialized");
        require(currentYear == 0, "Year 0 only");

        currentYear = 5;
    }

    function sell(uint256 landAmount) external {
        // TODO(student): liquidity initialized, Year 5 only, positive quantity, enough USDC.
        // Take approved LAND from msg.sender, then pay USDC atomically.
        // No arbitrary tokens, variable market prices, or on-chain reset.
        // revert NotImplemented();
        require(liquidityInitialized, "Not initialized");
        require(currentYear == 5, "Year 5 only");
        require(landAmount > 0, "Invalid amount");

        uint256 payment = landAmount * pricePerLand();

        require(usdc.balanceOf(address(this)) >= payment,
            "Insufficient USDC reserves");

        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payment);
    }
}
