// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    uint256 public constant INITIAL_SUPPLY = 1_000 * 10 ** 6; // 1,000 mock USDC, 6 decimals

    address public immutable admin;
    address public pool;
    bool public supplyMinted;

    error InvalidAddress();
    error NotAdmin();
    error NotPool();
    error PoolAlreadySet();
    error AlreadyMinted();

    event PoolSet(address indexed pool);
    event InitialSupplyMinted(address indexed pool, uint256 amount);

    constructor(address adminAddress) ERC20("Mock USDC", "mUSDC") {
        if (adminAddress == address(0)) revert InvalidAddress();
        admin = adminAddress;
        // No mint here: total supply starts at zero.
    }

    function setPool(address poolAddress) external {
        if (msg.sender != admin) revert NotAdmin();
        if (pool != address(0)) revert PoolAlreadySet();
        if (poolAddress == address(0)) revert InvalidAddress();
        pool = poolAddress;
        emit PoolSet(poolAddress);
    }

    function mintInitialSupply() external {
        if (pool == address(0) || msg.sender != pool) revert NotPool();
        if (supplyMinted) revert AlreadyMinted();
        supplyMinted = true;
        _mint(pool, INITIAL_SUPPLY);
        emit InitialSupplyMinted(pool, INITIAL_SUPPLY);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}
