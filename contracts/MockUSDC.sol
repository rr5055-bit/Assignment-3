// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    address public immutable admin;
    address public pool;
    bool public supplyMinted;

    constructor(address adminAddress) ERC20("Mock USDC", "mUSDC") {
        require(adminAddress != address(0), "ZeroAddress");
        admin = adminAddress;
    }

    function setPool(address poolAddress) external {
        require(msg.sender == admin, "NotAdmin");
        require(poolAddress != address(0), "ZeroAddress");
        require(pool == address(0), "PoolAlreadySet");
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        require(msg.sender == pool, "NotPool");
        require(!supplyMinted, "SupplyAlreadyMinted");
        supplyMinted = true;
        _mint(pool, 1_000 * 10 ** 6);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}
