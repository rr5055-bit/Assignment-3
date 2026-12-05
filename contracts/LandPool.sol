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

    // Prices in mock USDC base units (6 decimals) per whole LAND (0 decimals).
    uint256 private constant YEAR_0_PRICE = 1 * 10 ** 6;
    uint256 private constant YEAR_5_PRICE = 5 * 10 ** 6;

    event LiquidityInitialized(uint256 usdcAmount, uint256 landAmount);
    event UsdcRequested(address indexed to, uint256 usdcAmount);
    event Bought(address indexed buyer, uint256 landAmount, uint256 usdcPaid);
    event YearAdvanced(uint256 newYear, uint256 newPrice);
    event Sold(address indexed seller, uint256 landAmount, uint256 usdcReceived);

    modifier onlyAdmin() {
        require(msg.sender == admin, "LandPool: only admin");
        _;
    }

    modifier whenInitialized() {
        require(liquidityInitialized, "LandPool: liquidity not initialized");
        _;
    }

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        require(usdcAddress != address(0), "LandPool: zero USDC address");
        require(landAddress != address(0), "LandPool: zero LAND address");
        require(adminAddress != address(0), "LandPool: zero admin");
        require(usdcAddress != landAddress, "LandPool: identical tokens");
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external onlyAdmin {
        require(currentYear == 0, "LandPool: only at Year 0");
        require(!liquidityInitialized, "LandPool: already initialized");
        liquidityInitialized = true;
        // Both mints happen in this one transaction. If either reverts, the whole
        // transaction reverts, so both supplies and the flag roll back together.
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
        emit LiquidityInitialized(usdc.balanceOf(address(this)), land.balanceOf(address(this)));
    }

    function requestUsdc(uint256 usdcAmount) external onlyAdmin whenInitialized {
        require(usdcAmount > 0, "LandPool: amount must be positive");
        require(usdcAmount <= usdc.balanceOf(address(this)), "LandPool: exceeds USDC reserves");
        usdc.safeTransfer(msg.sender, usdcAmount);
        emit UsdcRequested(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 5 ? YEAR_5_PRICE : YEAR_0_PRICE;
    }

    function buy(uint256 landAmount) external whenInitialized {
        require(currentYear == 0, "LandPool: buying only at Year 0");
        require(landAmount > 0, "LandPool: amount must be positive");
        require(land.balanceOf(address(this)) >= landAmount, "LandPool: not enough LAND in pool");

        // Whole LAND (0 decimals) times price in USDC base units (6 decimals).
        uint256 payment = landAmount * pricePerLand();
        require(usdc.balanceOf(msg.sender) >= payment, "LandPool: not enough mock USDC in wallet");
        require(usdc.allowance(msg.sender, address(this)) >= payment, "LandPool: approve more mock USDC");

        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
        emit Bought(msg.sender, landAmount, payment);
    }

    function advanceFiveYears() external onlyAdmin whenInitialized {
        require(currentYear == 0, "LandPool: already advanced");
        currentYear = 5;
        emit YearAdvanced(currentYear, pricePerLand());
    }

    function sell(uint256 landAmount) external whenInitialized {
        require(currentYear == 5, "LandPool: selling only at Year 5");
        require(landAmount > 0, "LandPool: amount must be positive");

        uint256 payout = landAmount * pricePerLand();
        require(usdc.balanceOf(address(this)) >= payout, "LandPool: not enough USDC in pool");
        require(land.balanceOf(msg.sender) >= landAmount, "LandPool: not enough LAND in wallet");
        require(land.allowance(msg.sender, address(this)) >= landAmount, "LandPool: approve more LAND");

        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payout);
        emit Sold(msg.sender, landAmount, payout);
    }
}
