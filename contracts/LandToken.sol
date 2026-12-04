// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract LandToken is ERC20 {
    // LAND has 0 decimals, so this is 100 whole tokens.
    uint256 private constant INITIAL_SUPPLY = 100;

    address public immutable admin;
    address public pool;
    bool public supplyMinted;

    error ZeroAddress();
    error NotAdmin();
    error PoolAlreadySet();
    error NotPool();
    error SupplyAlreadyMinted();

    constructor(address adminAddress) ERC20("Land Token", "LAND") {
        if (adminAddress == address(0)) revert ZeroAddress();
        admin = adminAddress;
    }

    function setPool(address poolAddress) external {
        if (msg.sender != admin) revert NotAdmin();
        if (poolAddress == address(0)) revert ZeroAddress();
        if (pool != address(0)) revert PoolAlreadySet();
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        if (msg.sender != pool) revert NotPool();
        if (supplyMinted) revert SupplyAlreadyMinted();
        supplyMinted = true;
        _mint(pool, INITIAL_SUPPLY);
    }

    function decimals() public pure override returns (uint8) {
        return 0;
    }
}
