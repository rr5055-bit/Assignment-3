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

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        require(usdcAddress != address(0) && landAddress != address(0) && adminAddress != address(0), "Zero address");
        require(usdcAddress != landAddress, "Identical tokens");
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    modifier onlyAdmin() {
        require(msg.sender == admin, "Admin only");
        _;
    }

    modifier initialized() {
        require(liquidityInitialized, "Not initialized");
        _;
    }

    function initializeLiquidity() external onlyAdmin {
        require(currentYear == 0, "Year 0 only");
        require(!liquidityInitialized, "Already initialized");
        // A failed mint reverts this flag and the other mint as well.
        liquidityInitialized = true;
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
    }

    function requestUsdc(uint256 usdcAmount) external onlyAdmin initialized {
        require(usdcAmount > 0, "Zero amount");
        require(usdc.balanceOf(address(this)) >= usdcAmount, "Insufficient USDC reserve");
        usdc.safeTransfer(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 0 ? 1_000_000 : 5_000_000;
    }

    function buy(uint256 landAmount) external initialized {
        require(currentYear == 0, "Year 0 only");
        require(landAmount > 0, "Zero amount");
        require(land.balanceOf(address(this)) >= landAmount, "Insufficient LAND reserve");
        uint256 payment = landAmount * pricePerLand();
        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
    }

    function advanceFiveYears() external onlyAdmin initialized {
        require(currentYear == 0, "Year 0 only");
        currentYear = 5;
    }

    function sell(uint256 landAmount) external initialized {
        require(currentYear == 5, "Year 5 only");
        require(landAmount > 0, "Zero amount");
        uint256 payment = landAmount * pricePerLand();
        require(usdc.balanceOf(address(this)) >= payment, "Insufficient USDC reserve");
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payment);
    }
}
