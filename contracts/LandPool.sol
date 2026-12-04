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

    error InvalidAddress();
    error Unauthorized();
    error InvalidYear();
    error AlreadyInitialized();
    error NotInitialized();
    error InvalidAmount();
    error InsufficientReserves();

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        if (usdcAddress == address(0) || landAddress == address(0) ||
            adminAddress == address(0) || usdcAddress == landAddress) revert InvalidAddress();
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    modifier onlyAdmin() {
        if (msg.sender != admin) revert Unauthorized();
        _;
    }

    modifier initialized() {
        if (!liquidityInitialized) revert NotInitialized();
        _;
    }

    function initializeLiquidity() external onlyAdmin {
        if (currentYear != 0) revert InvalidYear();
        if (liquidityInitialized) revert AlreadyInitialized();
        // Any failed mint rolls back both mints and this flag.
        liquidityInitialized = true;
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
    }

    function requestUsdc(uint256 usdcAmount) external onlyAdmin initialized {
        if (usdcAmount == 0) revert InvalidAmount();
        if (usdc.balanceOf(address(this)) < usdcAmount) revert InsufficientReserves();
        usdc.safeTransfer(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 0 ? 1_000_000 : 5_000_000;
    }

    function buy(uint256 landAmount) external initialized {
        if (currentYear != 0) revert InvalidYear();
        if (landAmount == 0) revert InvalidAmount();
        if (land.balanceOf(address(this)) < landAmount) revert InsufficientReserves();
        // LAND has zero decimals; the quote is already in USDC base units.
        usdc.safeTransferFrom(msg.sender, address(this), landAmount * pricePerLand());
        land.safeTransfer(msg.sender, landAmount);
    }

    function advanceFiveYears() external onlyAdmin initialized {
        if (currentYear != 0) revert InvalidYear();
        currentYear = 5;
    }

    function sell(uint256 landAmount) external initialized {
        if (currentYear != 5) revert InvalidYear();
        if (landAmount == 0) revert InvalidAmount();
        // This division enforces the reserve bound before multiplying.
        uint256 price = pricePerLand();
        if (landAmount > usdc.balanceOf(address(this)) / price) revert InsufficientReserves();
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, landAmount * price);
    }
}
