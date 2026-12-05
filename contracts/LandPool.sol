// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MockUSDC} from "./MockUSDC.sol";
import {LandToken} from "./LandToken.sol";

contract LandPool {
    using SafeERC20 for IERC20;

    uint256 private constant USDC_UNIT = 10**6;

    IERC20 public immutable usdc;
    IERC20 public immutable land;
    address public immutable admin;
    uint256 public currentYear;
    bool public liquidityInitialized;

    modifier onlyAdmin() {
        require(msg.sender == admin, "Admin only");
        _;
    }

    modifier whenInitialized() {
        require(liquidityInitialized, "Liquidity not initialized");
        _;
    }

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        require(adminAddress != address(0), "Admin cannot be zero");
        require(usdcAddress != address(0) && landAddress != address(0), "Token cannot be zero");
        require(usdcAddress != landAddress, "Tokens must differ");
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external onlyAdmin {
        require(currentYear == 0, "Year 0 only");
        require(!liquidityInitialized, "Liquidity already initialized");
        liquidityInitialized = true;
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
    }

    function requestUsdc(uint256 usdcAmount) external onlyAdmin whenInitialized {
        require(usdcAmount > 0, "Request must be positive");
        require(usdcAmount <= usdc.balanceOf(address(this)), "Insufficient USDC reserves");
        usdc.safeTransfer(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 0 ? USDC_UNIT : 5 * USDC_UNIT;
    }

    function buy(uint256 landAmount) external whenInitialized {
        require(currentYear == 0, "Buying requires Year 0");
        require(landAmount > 0, "Amount must be positive");
        require(landAmount <= land.balanceOf(address(this)), "Insufficient LAND reserves");
        uint256 payment = landAmount * pricePerLand();
        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
    }

    function advanceFiveYears() external onlyAdmin whenInitialized {
        require(currentYear == 0, "Already at Year 5");
        currentYear = 5;
    }

    function sell(uint256 landAmount) external whenInitialized {
        require(currentYear == 5, "Selling requires Year 5");
        require(landAmount > 0, "Amount must be positive");
        uint256 payout = landAmount * pricePerLand();
        require(payout <= usdc.balanceOf(address(this)), "Insufficient USDC reserves");
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payout);
    }
}
