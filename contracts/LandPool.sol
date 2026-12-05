// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MockUSDC} from "./MockUSDC.sol";
import {LandToken} from "./LandToken.sol";

contract LandPool {
    using SafeERC20 for IERC20;

    // LAND has 0 decimals, so one whole LAND is one base unit. Prices are quoted
    // in mock USDC base units (6 decimals) per whole LAND.
    uint256 public constant YEAR_ZERO_PRICE = 1 * 10 ** 6;
    uint256 public constant YEAR_FIVE_PRICE = 5 * 10 ** 6;
    uint256 public constant FINAL_YEAR = 5;

    IERC20 public immutable usdc;
    IERC20 public immutable land;
    address public immutable admin;
    uint256 public currentYear;
    bool public liquidityInitialized;

    error ZeroAddress();
    error IdenticalTokens();
    error NotAdmin();
    error AlreadyInitialized();
    error NotInitialized();
    error WrongYear(uint256 required, uint256 current);
    error ZeroAmount();
    error InsufficientUsdcReserve(uint256 requested, uint256 available);
    error InsufficientLandReserve(uint256 requested, uint256 available);

    event LiquidityInitialized(uint256 usdcAmount, uint256 landAmount);
    event UsdcRequested(address indexed to, uint256 usdcAmount);
    event LandBought(address indexed buyer, uint256 landAmount, uint256 usdcPaid);
    event LandSold(address indexed seller, uint256 landAmount, uint256 usdcReceived);
    event YearAdvanced(uint256 newYear, uint256 newPrice);

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    modifier whenInitialized() {
        if (!liquidityInitialized) revert NotInitialized();
        _;
    }

    modifier onlyYear(uint256 year) {
        if (currentYear != year) revert WrongYear(year, currentYear);
        _;
    }

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        if (usdcAddress == address(0) || landAddress == address(0) || adminAddress == address(0)) {
            revert ZeroAddress();
        }
        if (usdcAddress == landAddress) revert IdenticalTokens();
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external onlyAdmin onlyYear(0) {
        if (liquidityInitialized) revert AlreadyInitialized();
        liquidityInitialized = true;
        // Either mint reverting bubbles up and rolls back the flag and the other mint.
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
        emit LiquidityInitialized(usdc.balanceOf(address(this)), land.balanceOf(address(this)));
    }

    function requestUsdc(uint256 usdcAmount) external onlyAdmin whenInitialized {
        if (usdcAmount == 0) revert ZeroAmount();
        uint256 available = usdc.balanceOf(address(this));
        if (usdcAmount > available) revert InsufficientUsdcReserve(usdcAmount, available);
        usdc.safeTransfer(msg.sender, usdcAmount);
        emit UsdcRequested(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 0 ? YEAR_ZERO_PRICE : YEAR_FIVE_PRICE;
    }

    function buy(uint256 landAmount) external whenInitialized onlyYear(0) {
        if (landAmount == 0) revert ZeroAmount();
        uint256 available = land.balanceOf(address(this));
        if (landAmount > available) revert InsufficientLandReserve(landAmount, available);
        uint256 payment = landAmount * pricePerLand();
        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
        emit LandBought(msg.sender, landAmount, payment);
    }

    function advanceFiveYears() external onlyAdmin whenInitialized onlyYear(0) {
        currentYear = FINAL_YEAR;
        emit YearAdvanced(FINAL_YEAR, pricePerLand());
    }

    function sell(uint256 landAmount) external whenInitialized onlyYear(FINAL_YEAR) {
        if (landAmount == 0) revert ZeroAmount();
        // Checked multiplication: an absurd quantity reverts instead of wrapping.
        uint256 payout = landAmount * pricePerLand();
        uint256 available = usdc.balanceOf(address(this));
        if (payout > available) revert InsufficientUsdcReserve(payout, available);
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payout);
        emit LandSold(msg.sender, landAmount, payout);
    }
}
