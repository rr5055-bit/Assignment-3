// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MockUSDC} from "./MockUSDC.sol";
import {LandToken} from "./LandToken.sol";

contract LandPool {
    using SafeERC20 for IERC20;

    uint256 public constant YEAR_START = 0;
    uint256 public constant YEAR_END = 5;
    // Prices are mock USDC BASE UNITS (6 decimals) per WHOLE LAND (0 decimals),
    // so payment = landAmount * price needs no further decimal scaling.
    uint256 public constant PRICE_YEAR_0 = 1 * 10 ** 6;
    uint256 public constant PRICE_YEAR_5 = 5 * 10 ** 6;

    IERC20 public immutable usdc;
    IERC20 public immutable land;
    address public immutable admin;
    uint256 public currentYear;
    bool public liquidityInitialized;

    error InvalidAddress();
    error IdenticalTokens();
    error NotAdmin();
    error AlreadyInitialized();
    error NotInitialized();
    error WrongYear();
    error ZeroAmount();
    error InsufficientReserve();

    event LiquidityInitialized(uint256 usdcAmount, uint256 landAmount);
    event UsdcRequested(address indexed to, uint256 usdcAmount);
    event Bought(address indexed buyer, uint256 landAmount, uint256 usdcPaid);
    event YearAdvanced(uint256 fromYear, uint256 toYear);
    event Sold(address indexed seller, uint256 landAmount, uint256 usdcReceived);

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    modifier whenInitialized() {
        if (!liquidityInitialized) revert NotInitialized();
        _;
    }

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        if (usdcAddress == address(0) || landAddress == address(0) || adminAddress == address(0)) {
            revert InvalidAddress();
        }
        if (usdcAddress == landAddress) revert IdenticalTokens();
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external onlyAdmin {
        if (liquidityInitialized) revert AlreadyInitialized();
        if (currentYear != YEAR_START) revert WrongYear();
        // Set the flag first (checks-effects-interactions). Both mints run in this
        // one transaction, so if either reverts, the flag and any minted supply roll back.
        liquidityInitialized = true;
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
        emit LiquidityInitialized(usdc.balanceOf(address(this)), land.balanceOf(address(this)));
    }

    function requestUsdc(uint256 usdcAmount) external onlyAdmin whenInitialized {
        if (usdcAmount == 0) revert ZeroAmount();
        if (usdcAmount > usdc.balanceOf(address(this))) revert InsufficientReserve();
        usdc.safeTransfer(msg.sender, usdcAmount);
        emit UsdcRequested(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == YEAR_END ? PRICE_YEAR_5 : PRICE_YEAR_0;
    }

    function buy(uint256 landAmount) external whenInitialized {
        if (currentYear != YEAR_START) revert WrongYear();
        if (landAmount == 0) revert ZeroAmount();
        if (landAmount > land.balanceOf(address(this))) revert InsufficientReserve();
        uint256 payment = landAmount * pricePerLand();
        // Both legs in one transaction; SafeERC20 reverts the whole swap if either fails
        // (missing approval or wallet balance surfaces as the token's ERC20 error).
        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
        emit Bought(msg.sender, landAmount, payment);
    }

    function advanceFiveYears() external onlyAdmin whenInitialized {
        if (currentYear != YEAR_START) revert WrongYear();
        currentYear = YEAR_END; // phase change only; no tokens move
        emit YearAdvanced(YEAR_START, YEAR_END);
    }

    function sell(uint256 landAmount) external whenInitialized {
        if (currentYear != YEAR_END) revert WrongYear();
        if (landAmount == 0) revert ZeroAmount();
        uint256 payout = landAmount * pricePerLand();
        if (payout > usdc.balanceOf(address(this))) revert InsufficientReserve();
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payout);
        emit Sold(msg.sender, landAmount, payout);
    }
}
