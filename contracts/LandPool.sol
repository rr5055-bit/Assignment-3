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
        require(usdcAddress != address(0) && landAddress != address(0) && adminAddress != address(0), "Zero address");
        require(usdcAddress != landAddress, "Identical tokens");
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external {
        require(msg.sender == admin, "Admin only");
        require(currentYear == 0 && !liquidityInitialized, "Already initialized");
        liquidityInitialized = true;
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
    }

    function requestUsdc(uint256 usdcAmount) external {
        require(msg.sender == admin, "Admin only");
        require(liquidityInitialized, "Initialize first");
        require(usdcAmount > 0, "Zero amount");
        usdc.safeTransfer(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 0 ? 1_000_000 : 5_000_000;
    }

    function buy(uint256 landAmount) external {
        require(liquidityInitialized && currentYear == 0, "Buying unavailable");
        require(landAmount > 0, "Zero amount");
        usdc.safeTransferFrom(msg.sender, address(this), landAmount * pricePerLand());
        land.safeTransfer(msg.sender, landAmount);
    }

    function advanceFiveYears() external {
        require(msg.sender == admin, "Admin only");
        require(liquidityInitialized && currentYear == 0, "Cannot advance");
        currentYear = 5;
    }

    function sell(uint256 landAmount) external {
        require(liquidityInitialized && currentYear == 5, "Selling unavailable");
        require(landAmount > 0, "Zero amount");
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, landAmount * pricePerLand());
    }
}
