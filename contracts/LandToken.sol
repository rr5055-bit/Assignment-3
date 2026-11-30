// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract LandToken is ERC20 {
    address public immutable admin;
    address public pool;
    bool public supplyMinted;
    error Unauthorized();
    error InvalidAddress();
    error AlreadyConfigured();
    error AlreadyMinted();

    constructor(address adminAddress) ERC20("Land Token", "LAND") {
        if (adminAddress == address(0)) revert InvalidAddress();
        admin = adminAddress;
    }

    function setPool(address poolAddress) external {
        if (msg.sender != admin) revert Unauthorized();
        if (poolAddress == address(0)) revert InvalidAddress();
        if (pool != address(0)) revert AlreadyConfigured();
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        if (msg.sender != pool || pool == address(0)) revert Unauthorized();
        if (supplyMinted) revert AlreadyMinted();
        supplyMinted = true;
        _mint(pool, 100);
    }

    function decimals() public pure override returns (uint8) {
        return 0;
    }
}
