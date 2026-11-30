// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    address public immutable admin;
    address public pool;
    bool public supplyMinted;
    error NotImplemented();
    error ZeroAddress();
    error NotAdmin();
    error NotPool();
    error PoolAlreadySet();
    error AlreadyMinted();
    error NotContract();

    uint256 public constant INITIAL_SUPPLY = 1_000 * 10 ** 6;

    constructor(address adminAddress) ERC20("Mock USDC", "mUSDC") {
        if (adminAddress == address(0)) revert ZeroAddress();
        admin = adminAddress;
    }

    function setPool(address poolAddress) external {
        if (msg.sender != admin) revert NotAdmin();
        if (poolAddress == address(0)) revert ZeroAddress();
        if (poolAddress.code.length == 0) revert NotContract();
        if (pool != address(0)) revert PoolAlreadySet();
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        if (pool == address(0) || msg.sender != pool) revert NotPool();
        if (supplyMinted) revert AlreadyMinted();
        supplyMinted = true;
        _mint(pool, INITIAL_SUPPLY);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}
