// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MockUSDC} from "./MockUSDC.sol";
import {LandToken} from "./LandToken.sol";

contract LandPool {
    using SafeERC20 for IERC20;

    uint256 private constant YEAR_0_PRICE = 1 * 10 ** 6;
    uint256 private constant YEAR_5_PRICE = 5 * 10 ** 6;

    IERC20 public immutable usdc;
    IERC20 public immutable land;
    address public immutable admin;
    uint256 public currentYear;
    bool public liquidityInitialized;

    error NotImplemented();
    error ZeroAddress();
    error IdenticalTokens();
    error NotAdmin();
    error AlreadyInitialized();
    error NotInitialized();
    error WrongYear();
    error ZeroAmount();
    error InsufficientReserves();

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        if (usdcAddress == address(0) || landAddress == address(0) || adminAddress == address(0)) {
            revert ZeroAddress();
        }
        if (usdcAddress == landAddress) revert IdenticalTokens();
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external {
        if (msg.sender != admin) revert NotAdmin();
        if (currentYear != 0) revert WrongYear();
        if (liquidityInitialized) revert AlreadyInitialized();
        liquidityInitialized = true;
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
    }

    function requestUsdc(uint256 usdcAmount) external {
        if (msg.sender != admin) revert NotAdmin();
        if (!liquidityInitialized) revert NotInitialized();
        if (usdcAmount == 0) revert ZeroAmount();
        if (usdcAmount > usdc.balanceOf(address(this))) revert InsufficientReserves();
        usdc.safeTransfer(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 0 ? YEAR_0_PRICE : YEAR_5_PRICE;
    }

    function buy(uint256 landAmount) external {
        if (!liquidityInitialized) revert NotInitialized();
        if (currentYear != 0) revert WrongYear();
        if (landAmount == 0) revert ZeroAmount();
        if (landAmount > land.balanceOf(address(this))) revert InsufficientReserves();
        uint256 payment = landAmount * pricePerLand();
        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
    }

    function advanceFiveYears() external {
        if (msg.sender != admin) revert NotAdmin();
        if (!liquidityInitialized) revert NotInitialized();
        if (currentYear != 0) revert WrongYear();
        currentYear = 5;
    }

    function sell(uint256 landAmount) external {
        if (!liquidityInitialized) revert NotInitialized();
        if (currentYear != 5) revert WrongYear();
        if (landAmount == 0) revert ZeroAmount();
        uint256 payout = landAmount * pricePerLand();
        if (payout > usdc.balanceOf(address(this))) revert InsufficientReserves();
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payout);
    }
}
