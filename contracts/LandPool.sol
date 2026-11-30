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

    error Unauthorized();
    error InvalidAddress();
    error AlreadyInitialized();
    error NotInitialized();
    error WrongYear();
    error InvalidAmount();
    error InsufficientReserve();
    error InsufficientBalance();
    error InsufficientAllowance();

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        if (usdcAddress == address(0) || landAddress == address(0) || adminAddress == address(0) || usdcAddress == landAddress) {
            revert InvalidAddress();
        }
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external {
        if (msg.sender != admin) revert Unauthorized();
        if (currentYear != 0) revert WrongYear();
        if (liquidityInitialized) revert AlreadyInitialized();
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
        liquidityInitialized = true;
    }

    function requestUsdc(uint256 usdcAmount) external {
        if (msg.sender != admin) revert Unauthorized();
        if (!liquidityInitialized) revert NotInitialized();
        if (usdcAmount == 0) revert InvalidAmount();
        if (usdc.balanceOf(address(this)) < usdcAmount) revert InsufficientReserve();
        usdc.safeTransfer(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 0 ? 1_000_000 : 5_000_000;
    }

    function buy(uint256 landAmount) external {
        if (!liquidityInitialized) revert NotInitialized();
        if (currentYear != 0) revert WrongYear();
        if (landAmount == 0) revert InvalidAmount();
        if (land.balanceOf(address(this)) < landAmount) revert InsufficientReserve();
        uint256 payment = landAmount * pricePerLand();
        if (usdc.balanceOf(msg.sender) < payment) revert InsufficientBalance();
        if (usdc.allowance(msg.sender, address(this)) < payment) revert InsufficientAllowance();
        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
    }

    function advanceFiveYears() external {
        if (msg.sender != admin) revert Unauthorized();
        if (!liquidityInitialized) revert NotInitialized();
        if (currentYear != 0) revert WrongYear();
        currentYear = 5;
    }

    function sell(uint256 landAmount) external {
        if (!liquidityInitialized) revert NotInitialized();
        if (currentYear != 5) revert WrongYear();
        if (landAmount == 0) revert InvalidAmount();
        uint256 payment = landAmount * pricePerLand();
        if (usdc.balanceOf(address(this)) < payment) revert InsufficientReserve();
        if (land.balanceOf(msg.sender) < landAmount) revert InsufficientBalance();
        if (land.allowance(msg.sender, address(this)) < landAmount) revert InsufficientAllowance();
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payment);
    }
}
