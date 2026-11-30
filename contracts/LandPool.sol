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
    error ZeroAddress();
    error SameToken();
    error NotAdmin();
    error AlreadyInitialized();
    error NotInitialized();
    error WrongYear();
    error ZeroAmount();
    error InsufficientReserves();

    event LiquidityInitialized(uint256 usdcAmount, uint256 landAmount);
    event UsdcRequested(address indexed to, uint256 usdcAmount);
    event Bought(address indexed buyer, uint256 landAmount, uint256 usdcPaid);
    event YearAdvanced(uint256 newYear);
    event Sold(address indexed seller, uint256 landAmount, uint256 usdcReceived);

    uint256 private constant USDC_UNIT = 10 ** 6;

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    modifier initialized() {
        if (!liquidityInitialized) revert NotInitialized();
        _;
    }

    constructor(address usdcAddress, address landAddress, address adminAddress) {
        if (usdcAddress == address(0) || landAddress == address(0) || adminAddress == address(0)) {
            revert ZeroAddress();
        }
        if (usdcAddress == landAddress) revert SameToken();
        usdc = IERC20(usdcAddress);
        land = IERC20(landAddress);
        admin = adminAddress;
    }

    function initializeLiquidity() external onlyAdmin {
        if (currentYear != 0) revert WrongYear();
        if (liquidityInitialized) revert AlreadyInitialized();
        liquidityInitialized = true;
        // If either mint reverts, the whole transaction (both mints and the flag) rolls back.
        MockUSDC(address(usdc)).mintInitialSupply();
        LandToken(address(land)).mintInitialSupply();
        emit LiquidityInitialized(usdc.balanceOf(address(this)), land.balanceOf(address(this)));
    }

    function requestUsdc(uint256 usdcAmount) external onlyAdmin initialized {
        if (usdcAmount == 0) revert ZeroAmount();
        if (usdcAmount > usdc.balanceOf(address(this))) revert InsufficientReserves();
        usdc.safeTransfer(msg.sender, usdcAmount);
        emit UsdcRequested(msg.sender, usdcAmount);
    }

    function pricePerLand() public view returns (uint256) {
        return currentYear == 5 ? 5 * USDC_UNIT : 1 * USDC_UNIT;
    }

    function buy(uint256 landAmount) external initialized {
        if (currentYear != 0) revert WrongYear();
        if (landAmount == 0) revert ZeroAmount();
        if (landAmount > land.balanceOf(address(this))) revert InsufficientReserves();
        uint256 payment = landAmount * pricePerLand();
        usdc.safeTransferFrom(msg.sender, address(this), payment);
        land.safeTransfer(msg.sender, landAmount);
        emit Bought(msg.sender, landAmount, payment);
    }

    function advanceFiveYears() external onlyAdmin initialized {
        if (currentYear != 0) revert WrongYear();
        currentYear = 5;
        emit YearAdvanced(5);
    }

    function sell(uint256 landAmount) external initialized {
        if (currentYear != 5) revert WrongYear();
        if (landAmount == 0) revert ZeroAmount();
        uint256 payout = landAmount * pricePerLand();
        if (payout > usdc.balanceOf(address(this))) revert InsufficientReserves();
        land.safeTransferFrom(msg.sender, address(this), landAmount);
        usdc.safeTransfer(msg.sender, payout);
        emit Sold(msg.sender, landAmount, payout);
    }
}
