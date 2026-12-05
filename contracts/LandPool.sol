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

    uint256 private constant USDC_UNIT = 10 ** 6; // mock USDC has 6 decimals
    uint256 private constant START_YEAR = 0;
    uint256 private constant END_YEAR = 5;

    error NotImplemented();

    event LiquidityInitialized(uint256 usdcAmount, uint256 landAmount);
    event UsdcRequested(address indexed to, uint256 usdcAmount);
    event Bought(address indexed buyer, uint256 landAmount, uint256 usdcPaid);
    event YearAdvanced(uint256 fromYear, uint256 toYear);
    event Sold(address indexed seller, uint256 landAmount, uint256 usdcReceived);

    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin");
        _;
    }

    modifier whenInitialized() {
        require(liquidityInitialized, "Liquidity not initialized");
        _;
    }

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        require(usdcAddress != address(0), "USDC is zero address");
        require(landAddress != address(0), "LAND is zero address");
        require(adminAddress != address(0), "Admin is zero address");
        require(usdcAddress != landAddress, "Tokens must differ");
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external onlyAdmin {
        require(!liquidityInitialized, "Liquidity already initialized");
        require(currentYear == START_YEAR, "Only at Year 0");
        liquidityInitialized = true;
        // If either mint reverts, this whole transaction reverts, rolling back
        // the other mint and the flag above.
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
        emit LiquidityInitialized(usdc.balanceOf(address(this)), land.balanceOf(address(this)));
    }

    function requestUsdc(uint256 usdcAmount) external onlyAdmin whenInitialized {
        require(usdcAmount > 0, "Amount must be positive");
        require(usdcAmount <= usdc.balanceOf(address(this)), "Insufficient USDC reserves");
        usdc.safeTransfer(msg.sender, usdcAmount);
        emit UsdcRequested(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        if (currentYear == END_YEAR) return 5 * USDC_UNIT;
        return 1 * USDC_UNIT;
    }

    function buy(uint256 landAmount) external whenInitialized {
        require(currentYear == START_YEAR, "Buying only at Year 0");
        require(landAmount > 0, "Amount must be positive");
        require(landAmount <= land.balanceOf(address(this)), "Insufficient LAND reserves");
        uint256 payment = landAmount * pricePerLand();
        require(usdc.balanceOf(msg.sender) >= payment, "Insufficient USDC balance");
        require(usdc.allowance(msg.sender, address(this)) >= payment, "Insufficient USDC allowance");
        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
        emit Bought(msg.sender, landAmount, payment);
    }

    function advanceFiveYears() external onlyAdmin whenInitialized {
        require(currentYear == START_YEAR, "Already advanced");
        currentYear = END_YEAR;
        emit YearAdvanced(START_YEAR, END_YEAR);
    }

    function sell(uint256 landAmount) external whenInitialized {
        require(currentYear == END_YEAR, "Selling only at Year 5");
        require(landAmount > 0, "Amount must be positive");
        uint256 payout = landAmount * pricePerLand();
        require(payout <= usdc.balanceOf(address(this)), "Insufficient USDC reserves");
        require(land.balanceOf(msg.sender) >= landAmount, "Insufficient LAND balance");
        require(land.allowance(msg.sender, address(this)) >= landAmount, "Insufficient LAND allowance");
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payout);
        emit Sold(msg.sender, landAmount, payout);
    }
}
