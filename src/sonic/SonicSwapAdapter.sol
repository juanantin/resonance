// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ISwapAdapter} from "../interfaces/ISwapAdapter.sol";
import {TickPrice} from "../libraries/TickPrice.sol";
import {IV3Pool, V3Legs} from "./V3Legs.sol";

interface IWrappedS {
    function deposit() external payable;
    function transfer(address to, uint256 amount) external returns (bool);
}

/// @title SonicSwapAdapter
/// @notice Buys reward tokens with S through the pools in `V3Legs`, calling each v3-style pool
///         directly (Uniswap v3 and Shadow share the same swap and callback). Native S is wrapped
///         to wS first; the route then sells down `tokenIn`'s chain until it meets `tokenOut`'s
///         chain and buys up to `tokenOut`. Buying wS itself is a plain wrap.
///         Exact input; reverts unless the whole input is used and at least `minOut` reaches the
///         recipient. Holds no funds and has no owner. The vault's own 4% check (against the
///         oracle's averaged price) still applies.
contract SonicSwapAdapter is V3Legs, ISwapAdapter {
    using SafeERC20 for IERC20;

    uint256 internal constant MAX_HOPS = 4;

    struct Hop {
        IV3Pool pool;
        bool zeroForOne;
        address tokenIn;
    }

    /// The pool allowed to call back right now (set around each swap).
    address private _expected;

    error BadValue();
    error BadRoute();
    error PartialFill();
    error NotPool();
    error InsufficientOutput(uint256 out, uint256 minOut);

    constructor(address base_, address[] memory tokens, IV3Pool[] memory pools) V3Legs(base_, tokens, pools) {}

    function swap(address tokenIn, address tokenOut, uint256 amountIn, uint256 minOut, address recipient)
        external
        payable
        returns (uint256 amountOut)
    {
        if (amountIn == 0 || amountIn > uint256(type(int256).max)) revert BadValue();
        if (tokenIn == address(0)) {
            if (msg.value != amountIn) revert BadValue();
            IWrappedS(base).deposit{value: amountIn}();
            tokenIn = base;
        } else {
            if (msg.value != 0) revert BadValue();
            IERC20(tokenIn).safeTransferFrom(msg.sender, address(this), amountIn);
        }
        if (tokenOut == base && tokenIn == base) {
            IERC20(base).safeTransfer(recipient, amountIn);
            amountOut = amountIn;
        } else {
            Hop[] memory hops = route(tokenIn, tokenOut);
            uint256 amt = amountIn;
            for (uint256 i; i < hops.length; ++i) {
                Hop memory h = hops[i];
                address to = i + 1 == hops.length ? recipient : address(this);
                _expected = address(h.pool);
                (int256 a0, int256 a1) = h.pool.swap(
                    to,
                    h.zeroForOne,
                    int256(amt),
                    h.zeroForOne ? TickPrice.MIN_SQRT_PRICE + 1 : TickPrice.MAX_SQRT_PRICE - 1,
                    abi.encode(h.tokenIn)
                );
                _expected = address(0);
                (int256 paid, int256 got) = h.zeroForOne ? (a0, a1) : (a1, a0);
                if (paid != int256(amt) || got >= 0) revert PartialFill();
                amt = uint256(-got);
            }
            amountOut = amt;
        }
        if (amountOut < minOut) revert InsufficientOutput(amountOut, minOut);
    }

    /// Pays the pool the input it asked for (Uniswap v3 and Shadow both call this name).
    function uniswapV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data) external {
        if (msg.sender != _expected || !isLegPool[msg.sender]) revert NotPool();
        address tokenIn = abi.decode(data, (address));
        uint256 owed = uint256(amount0Delta > 0 ? amount0Delta : amount1Delta);
        IERC20(tokenIn).safeTransfer(msg.sender, owed);
    }

    /// @notice The hops this adapter takes from `tokenIn` to `tokenOut`.
    function route(address tokenIn, address tokenOut) public view returns (Hop[] memory hops) {
        if (tokenIn == address(0)) tokenIn = base;
        if (tokenIn == tokenOut) revert BadRoute();
        (address[] memory a, uint256 na) = _chain(tokenIn);
        (address[] memory b, uint256 nb) = _chain(tokenOut);
        (uint256 ia, uint256 ib) = _meet(a, na, b, nb);
        uint256 n = ia + ib;
        if (n == 0 || n > MAX_HOPS) revert BadRoute();
        hops = new Hop[](n);
        for (uint256 i; i < ia; ++i) {
            Leg storage l = _legs[a[i]];
            hops[i] = Hop(l.pool, l.tokenIs0, a[i]); // sell the token for its quote
        }
        for (uint256 j; j < ib; ++j) {
            address t = b[ib - 1 - j];
            Leg storage l = _legs[t];
            hops[ia + j] = Hop(l.pool, !l.tokenIs0, l.quote); // buy the token with its quote
        }
    }
}
