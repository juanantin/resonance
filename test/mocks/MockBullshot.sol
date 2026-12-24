// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MockERC20} from "./MockERC20.sol";

/// @notice Wrapped native coin (wS on Sonic).
contract MockWETH is ERC20 {
    constructor() ERC20("Wrapped Sonic", "wS") {}

    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }

    function withdraw(uint256 amt) external {
        _burn(msg.sender, amt);
        (bool ok,) = msg.sender.call{value: amt}("");
        require(ok, "send");
    }
}

/// @notice Minimal stand-in for Bullshot's fee collector: books a launch's creator fees in the
///         quote (wS) and in the token itself, and pays them to the token's fee recipient when
///         anyone calls collectAll(token).
contract MockBullshotCollector {
    IERC20 public immutable quote;
    mapping(address => address) public recipient;
    mapping(address => uint256) public quoteOwed;
    mapping(address => uint256) public tokenOwed;

    constructor(IERC20 quote_) {
        quote = quote_;
    }

    function setRecipient(address token, address r) external {
        recipient[token] = r;
    }

    /// Quote fees must already be held here (deposit wS first); token fees are minted.
    function book(address token, uint256 quoteAmt, uint256 tokenAmt) external {
        quoteOwed[token] += quoteAmt;
        tokenOwed[token] += tokenAmt;
        if (tokenAmt != 0) MockERC20(token).mint(address(this), tokenAmt);
    }

    function collectAll(address token) external {
        address r = recipient[token];
        uint256 q = quoteOwed[token];
        uint256 t = tokenOwed[token];
        quoteOwed[token] = 0;
        tokenOwed[token] = 0;
        if (q != 0) quote.transfer(r, q);
        if (t != 0) IERC20(token).transfer(r, t);
    }
}
