// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract LandToken is ERC20 {
    address public immutable admin;
    address public pool;
    bool public supplyMinted;
    error NotImplemented();

    constructor(address adminAddress) ERC20("Land Token", "LAND") {
        require(adminAddress != address(0), "Invalid admin address");
        admin = adminAddress;
    }

    function setPool(address poolAddress) external {
        require(msg.sender == admin, "Only admin");
        require(poolAddress != address(0), "Invalid pool address");
        require(poolAddress.code.length > 0, "Pool must be a contract");
        require(pool == address(0), "Pool already set");

        pool = poolAddress;
    }

    function mintInitialSupply() external {
        require(msg.sender == pool, "Only pool");
        require(!supplyMinted, "Supply already minted");

        supplyMinted = true;
        _mint(pool, 100);
    }

    function decimals() public pure override returns (uint8) {
        return 0;
    }
}
