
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

     constructor(
         address usdcAddress,
         address landAddress,
         address adminAddress
     ) {
         // TODO(student): reject zero addresses and identical token addresses.
         require(usdcAddress != address(0), "Invalid USDC");
         require(landAddress != address(0), "Invalid LAND");
         require(adminAddress != address(0), "Invalid admin");
         require(usdcAddress != landAddress, "Identical tokens");

         usdc = IERC20(usdcAddress);
         land = IERC20(landAddress);
         admin = adminAddress;
     }

     function initializeLiquidity() external {
         // TODO(student): admin only, Year 0, exactly once.
         // Call mintInitialSupply() on BOTH configured tokens,
         // creating 1,000 mock USDC and 100 LAND directly in this pool.
         // Set liquidityInitialized atomically.
         // If either mint fails, both token supplies and this flag must roll back.

         require(msg.sender == admin, "Admin only");
         require(!liquidityInitialized, "Already initialized");
         require(currentYear == 0, "Not Year 0");

         liquidityInitialized = true;

         MockUSDC(address(usdc)).mintInitialSupply();
         LandToken(address(land)).mintInitialSupply();
     }

     function requestUsdc(uint256 usdcAmount) external {
         // TODO(student): admin only, after initialization,
         // positive USDC BASE units.
         // Transfer exactly usdcAmount from reserves to msg.sender.
         // Repeat requests are allowed in either year.

         require(msg.sender == admin, "Admin only");
         require(liquidityInitialized, "Pool not initialized");
         require(usdcAmount > 0, "Amount must be positive");
         require(
             usdc.balanceOf(address(this)) >= usdcAmount,
             "Insufficient USDC"
         );

         usdc.safeTransfer(msg.sender, usdcAmount);
     }

     function pricePerLand() public view returns (uint256) {
         // TODO(student): Year 0 = 1 USDC, Year 5 = 5 USDC.
         // Use USDC base units.

         return currentYear == 5
             ? 5 * 10 ** 6
             : 1 * 10 ** 6;
     }

     function buy(uint256 landAmount) external {
         // TODO(student): initialized, Year 0, positive quantity,
         // enough LAND, approved USDC payment.
         // Both transfers must happen atomically.

         require(liquidityInitialized, "Pool not initialized");
         require(currentYear == 0, "Buying only in Year 0");
         require(landAmount > 0, "Amount must be positive");
         require(
             land.balanceOf(address(this)) >= landAmount,
             "Insufficient LAND"
         );

         uint256 payment = landAmount * pricePerLand();

         usdc.safeTransferFrom(
             msg.sender,
             address(this),
             payment
         );

         land.safeTransfer(msg.sender, landAmount);
     }

     function advanceFiveYears() external {
         // TODO(student): admin only, liquidity initialized,
         // Year 0 -> Year 5 exactly once.
         // No token transfers.

         require(msg.sender == admin, "Admin only");
         require(liquidityInitialized, "Pool not initialized");
         require(currentYear == 0, "Already advanced");

         currentYear = 5;
     }

     function sell(uint256 landAmount) external {
         // TODO(student): initialized, Year 5, positive quantity,
         // enough USDC reserves.
         // Take approved LAND, then pay USDC atomically.

         require(liquidityInitialized, "Pool not initialized");
         require(currentYear == 5, "Selling only in Year 5");
         require(landAmount > 0, "Amount must be positive");

         uint256 payout = landAmount * pricePerLand();

         require(
             usdc.balanceOf(address(this)) >= payout,
             "Insufficient USDC"
         );

         land.safeTransferFrom(
             msg.sender,
             address(this),
             landAmount
         );

         usdc.safeTransfer(msg.sender, payout);
     }
 }
