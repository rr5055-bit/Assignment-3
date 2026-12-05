// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    address public immutable admin;
    address public pool;
    bool public supplyMinted;

    constructor(address adminAddress) ERC20("Mock USDC", "mUSDC") {
        require(adminAddress != address(0), "Zero admin");
        admin = adminAddress;
    }

    function setPool(address poolAddress) external {
        require(msg.sender == admin, "Admin only");
        require(pool == address(0), "Pool already set");
        require(poolAddress != address(0) && poolAddress.code.length > 0, "Invalid pool");
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        require(msg.sender == pool, "Pool only");
        require(!supplyMinted, "Supply already minted");
        supplyMinted = true;
        _mint(pool, 1_000 * 10**6);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}
