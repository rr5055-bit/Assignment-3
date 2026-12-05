// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract LandToken is ERC20 {
    address public immutable admin;
    address public pool;
    bool public supplyMinted;
    uint256 public constant INITIAL_SUPPLY = 100; // 100 whole LAND (0 decimals)

    constructor(address adminAddress) ERC20("Land Token", "LAND") {
        require(adminAddress != address(0), "Admin is zero address");
        admin = adminAddress; // No tokens are minted here: supply starts at zero.
    }

    function setPool(address poolAddress) external {
        require(msg.sender == admin, "Only admin");
        require(poolAddress != address(0), "Pool is zero address");
        require(poolAddress.code.length > 0, "Pool is not a contract");
        require(pool == address(0), "Pool already set");
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        require(pool != address(0), "Pool not set");
        require(msg.sender == pool, "Only pool");
        require(!supplyMinted, "Supply already minted");
        supplyMinted = true;
        _mint(pool, INITIAL_SUPPLY);
    }

    function decimals() public pure override returns (uint8) {
        return 0;
    }
}
