// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IBullshotFeeCollector {
    function collectAll(address token) external;
}

/// @title BullshotRelay
/// @notice The fee recipient named when $RESONANCE is launched on Bullshot. It exists because a
///         launch must name its fee recipient before the token (and so the vault, which needs the
///         token's address) exists. Deployed first, then linked once to the token and the vault;
///         from then on `collectAll(token)` (anyone; the vault calls it) collects the token's
///         fees from Bullshot's collector and passes everything it holds on to the vault. It has
///         no owner and no other function: nothing can redirect the fees after the link.
contract BullshotRelay {
    using SafeERC20 for IERC20;

    IBullshotFeeCollector public immutable collector;
    /// wS: the quote side of the fees.
    IERC20 public immutable quote;
    address public immutable deployer;
    address public token;
    address public vault;

    event Linked(address token, address vault);

    error NotDeployer();
    error AlreadyLinked();
    error NotLinked();
    error BadConfig();

    constructor(IBullshotFeeCollector collector_, IERC20 quote_) {
        if (address(collector_) == address(0) || address(quote_) == address(0)) revert BadConfig();
        collector = collector_;
        quote = quote_;
        deployer = msg.sender;
    }

    /// @notice One-time link (deployer only).
    function link(address token_, address vault_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (vault != address(0)) revert AlreadyLinked();
        if (token_ == address(0) || vault_ == address(0)) revert BadConfig();
        token = token_;
        vault = vault_;
        emit Linked(token_, vault_);
    }

    /// @notice Collect the token's fees from Bullshot and pass them (wS and the token) to the vault.
    function collectAll(address token_) external {
        address v = vault;
        if (v == address(0)) revert NotLinked();
        if (token_ != token) revert BadConfig();
        collector.collectAll(token_);
        uint256 q = quote.balanceOf(address(this));
        if (q != 0) quote.safeTransfer(v, q);
        uint256 t = IERC20(token_).balanceOf(address(this));
        if (t != 0) IERC20(token_).safeTransfer(v, t);
    }
}
