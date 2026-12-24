// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";

/// Uniswap-v3-style pool, as deployed on Sonic by Uniswap (Bullshot's launches) and by Shadow
/// (its concentrated-liquidity pools): same slot0, observe, fee and swap/callback.
interface IV3Pool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function fee() external view returns (uint24);
    function slot0()
        external
        view
        returns (uint160 sqrtPriceX96, int24 tick, uint16 obsIndex, uint16 obsCard, uint16 obsCardNext, uint8 feeProt, bool unlocked);
    function observe(uint32[] calldata secondsAgos)
        external
        view
        returns (int56[] memory tickCumulatives, uint160[] memory secondsPerLiquidityCumulativeX128s);
    function increaseObservationCardinalityNext(uint16 next) external;
    function swap(address recipient, bool zeroForOne, int256 amountSpecified, uint160 sqrtPriceLimitX96, bytes calldata data)
        external
        returns (int256 amount0, int256 amount1);
}

/// @title V3Legs
/// @notice The pools RESONANCE prices and trades through, fixed at deployment. Each token has one
///         "leg": the v3-style pool it trades in against its quote, which is wS (the base) or
///         another token with its own leg. Chains end at wS, e.g.
///           $RESONANCE → wS (its Bullshot pool on Uniswap v3),
///           USDC → wS (Shadow's wS/USDC pool, which gives S its dollar price),
///           a reward token → wS or → USDC → wS.
abstract contract V3Legs {
    uint256 internal constant MAX_DEPTH = 3;
    uint256 internal constant PIPS = 1_000_000;

    /// Wrapped S: the base every chain ends at.
    address public immutable base;

    struct Leg {
        IV3Pool pool;
        address quote;
        bool tokenIs0;
        uint8 decimals;
        bool known;
    }

    mapping(address => Leg) internal _legs;
    mapping(address => bool) public isLegPool;
    address[] internal _legTokens;

    error UnknownToken(address token);
    error BadConfig();

    constructor(address base_, address[] memory tokens, IV3Pool[] memory pools) {
        if (base_ == address(0) || tokens.length != pools.length) revert BadConfig();
        base = base_;
        for (uint256 i; i < tokens.length; ++i) {
            address t = tokens[i];
            IV3Pool p = pools[i];
            if (t == address(0) || t == base_ || _legs[t].known) revert BadConfig();
            address t0 = p.token0();
            address t1 = p.token1();
            if (t0 != t && t1 != t) revert BadConfig();
            Leg storage l = _legs[t];
            l.pool = p;
            l.tokenIs0 = t0 == t;
            l.quote = l.tokenIs0 ? t1 : t0;
            l.decimals = IERC20Metadata(t).decimals();
            l.known = true;
            isLegPool[address(p)] = true;
            _legTokens.push(t);
        }
        for (uint256 i; i < _legTokens.length; ++i) {
            _chain(_legTokens[i]);
        }
    }

    function legOf(address token) external view returns (Leg memory) {
        return _legs[token];
    }

    function legTokens() external view returns (address[] memory) {
        return _legTokens;
    }

    /// `token`, its quote, its quote's quote... down to (not including) the base.
    function _chain(address token) internal view returns (address[] memory path, uint256 n) {
        path = new address[](MAX_DEPTH);
        address t = token;
        while (t != base) {
            if (!_legs[t].known || n == MAX_DEPTH) revert UnknownToken(t);
            path[n++] = t;
            t = _legs[t].quote;
        }
    }

    /// Where two chains meet: sell `ia` legs down a's chain, then buy `ib` legs up b's.
    function _meet(address[] memory a, uint256 na, address[] memory b, uint256 nb)
        internal
        pure
        returns (uint256 ia, uint256 ib)
    {
        ia = na;
        ib = nb;
        for (uint256 j; j < nb && ib == nb; ++j) {
            for (uint256 i; i < na; ++i) {
                if (a[i] == b[j]) {
                    ia = i;
                    ib = j;
                    break;
                }
            }
        }
    }
}
