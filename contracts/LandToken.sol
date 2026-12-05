// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract LandToken is ERC20 {
    address public immutable admin;
    address public pool;
    bool public supplyMinted;
    error NotImplemented();

    // Fixed supply: 100 whole LAND (0 decimals).
    uint256 private constant INITIAL_SUPPLY = 100;

    constructor(address adminAddress) ERC20("Land Token", "LAND") {
        require(adminAddress != address(0), "LandToken: zero admin");
        admin = adminAddress;
        // No tokens are minted here, so the supply starts at zero.
    }

    function setPool(address poolAddress) external {
        require(msg.sender == admin, "LandToken: only admin");
        require(pool == address(0), "LandToken: pool already set");
        require(poolAddress != address(0), "LandToken: zero pool");
        require(poolAddress.code.length > 0, "LandToken: pool must be a contract");
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        require(pool != address(0), "LandToken: pool not set");
        require(msg.sender == pool, "LandToken: only pool");
        require(!supplyMinted, "LandToken: supply already minted");
        supplyMinted = true;
        _mint(pool, INITIAL_SUPPLY);
    }

    function decimals() public pure override returns (uint8) {
        return 0;
    }
}
