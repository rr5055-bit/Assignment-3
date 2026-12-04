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
        require(usdcAddress != address(0), "Invalid USDC address");
        require(landAddress != address(0), "Invalid LAND address");
        require(adminAddress != address(0), "Invalid admin address");
        require(usdcAddress != landAddress, "Tokens must be different");

        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external {
        require(msg.sender == admin, "Only admin");
        require(currentYear == 0, "Must be Year 0");
        require(!liquidityInitialized, "Liquidity already initialized");

        liquidityInitialized = true;

        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
    }

    function requestUsdc(uint256 usdcAmount) external {
        require(msg.sender == admin, "Only admin");
        require(liquidityInitialized, "Liquidity not initialized");
        require(usdcAmount > 0, "Amount must be positive");
        require(usdc.balanceOf(address(this)) >= usdcAmount, "Insufficient USDC reserves");

        usdc.safeTransfer(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        if (currentYear == 0) {
            return 1 * 10**6;
        }

        return 5 * 10**6;
    }

    function buy(uint256 landAmount) external {
        require(liquidityInitialized, "Liquidity not initialized");
        require(currentYear == 0, "Buying only allowed in Year 0");
        require(landAmount > 0, "Amount must be positive");
        require(land.balanceOf(address(this)) >= landAmount, "Insufficient LAND reserves");

        uint256 payment = landAmount * pricePerLand();

        require(usdc.balanceOf(msg.sender) >= payment, "Insufficient USDC balance");
        require(usdc.allowance(msg.sender, address(this)) >= payment, "Insufficient USDC allowance");

        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
    }

    function advanceFiveYears() external {
        require(msg.sender == admin, "Only admin");
        require(liquidityInitialized, "Liquidity not initialized");
        require(currentYear == 0, "Must be Year 0");

        currentYear = 5;
    }

    function sell(uint256 landAmount) external {
        require(liquidityInitialized, "Liquidity not initialized");
        require(currentYear == 5, "Selling only allowed in Year 5");
        require(landAmount > 0, "Amount must be positive");

        uint256 payment = landAmount * pricePerLand();

        require(usdc.balanceOf(address(this)) >= payment, "Insufficient USDC reserves");
        require(land.balanceOf(msg.sender) >= landAmount, "Insufficient LAND balance");
        require(land.allowance(msg.sender, address(this)) >= landAmount, "Insufficient LAND allowance");

        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payment);
    }
}
