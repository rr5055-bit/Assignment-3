// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    uint256 public constant INITIAL_SUPPLY = 1_000 * 10 ** 6;

    address public immutable admin;
    address public pool;
    bool public supplyMinted;

    error ZeroAddress();
    error NotAdmin();
    error NotPool();
    error PoolAlreadySet();
    error PoolNotContract();
    error SupplyAlreadyMinted();

    constructor(address adminAddress) ERC20("Mock USDC", "mUSDC") {
        if (adminAddress == address(0)) revert ZeroAddress();
        admin = adminAddress;
    }

    function setPool(address poolAddress) external {
        if (msg.sender != admin) revert NotAdmin();
        if (pool != address(0)) revert PoolAlreadySet();
        if (poolAddress == address(0)) revert ZeroAddress();
        if (poolAddress.code.length == 0) revert PoolNotContract();
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        // An unset pool is address(0), which can never be msg.sender.
        if (msg.sender != pool) revert NotPool();
        if (supplyMinted) revert SupplyAlreadyMinted();
        supplyMinted = true;
        _mint(pool, INITIAL_SUPPLY);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}
