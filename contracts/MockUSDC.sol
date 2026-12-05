// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    address public immutable admin;
    address public pool;
    bool public supplyMinted;
    error NotImplemented();

    // Fixed supply: 1,000 mock USDC with 6 decimals.
    uint256 private constant INITIAL_SUPPLY = 1_000 * 10 ** 6;

    constructor(address adminAddress) ERC20("Mock USDC", "mUSDC") {
        require(adminAddress != address(0), "MockUSDC: zero admin");
        admin = adminAddress;
        // No tokens are minted here, so the supply starts at zero.
    }

    function setPool(address poolAddress) external {
        require(msg.sender == admin, "MockUSDC: only admin");
        require(pool == address(0), "MockUSDC: pool already set");
        require(poolAddress != address(0), "MockUSDC: zero pool");
        require(poolAddress.code.length > 0, "MockUSDC: pool must be a contract");
        pool = poolAddress;
    }

    function mintInitialSupply() external {
        require(pool != address(0), "MockUSDC: pool not set");
        require(msg.sender == pool, "MockUSDC: only pool");
        require(!supplyMinted, "MockUSDC: supply already minted");
        supplyMinted = true;
        _mint(pool, INITIAL_SUPPLY);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}
