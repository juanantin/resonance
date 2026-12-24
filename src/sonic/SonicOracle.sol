// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IResonanceOracle} from "../interfaces/IResonanceOracle.sol";
import {TickPrice} from "../libraries/TickPrice.sol";
import {IV3Pool, V3Legs} from "./V3Legs.sol";

/// @title SonicOracle
/// @notice USD prices for RESONANCE on Sonic, read from the pools in `V3Legs`.
///
///         Every leg is a Uniswap-v3-style pool (Uniswap v3 for $RESONANCE, which Bullshot
///         launches there; Shadow's concentrated-liquidity pools for the rest), and these keep
///         their own price history: the time-weighted average comes straight from each pool's
///         `observe()`, over 30 minutes. A pool too young for 30 minutes of history falls back to
///         10 minutes, then 2, then its current price. At deployment the oracle asks each pool
///         to keep at least `cardinality` records, so a new pool's history fills quickly.
///
///         S's dollar price is wS → USDC (USDC = $1), always averaged; "spot" prices use the
///         pools' current price for the token itself.
///
///         `tokenUsd(token)` is the reference cost of buying the token with S: the average price
///         raised by each hop's pool fee, so the vault's 4% check measures slippage only.
///
///         No owner, nothing configurable after deployment. The vault and pricing contracts can
///         switch to a new oracle through their 48-hour timelock.
contract SonicOracle is V3Legs, IResonanceOracle {
    uint256 internal constant ONE = 1e18;
    uint256 internal constant Q96 = 2 ** 96;
    uint32 public constant WINDOW = 30 minutes;

    address public immutable resonance;
    /// Dollar stablecoin with a leg to wS; its price is taken as $1.
    address public immutable usd;

    error ZeroPrice();

    constructor(
        address base_,
        address[] memory tokens,
        IV3Pool[] memory pools,
        address resonance_,
        address usd_,
        uint16 cardinality
    ) V3Legs(base_, tokens, pools) {
        if (!_legs[resonance_].known || !_legs[usd_].known) revert BadConfig();
        resonance = resonance_;
        usd = usd_;
        if (cardinality != 0) {
            for (uint256 i; i < pools.length; ++i) {
                try pools[i].increaseObservationCardinalityNext(cardinality) {} catch {}
            }
        }
    }

    // ─────────────────────────── IResonanceOracle ───────────────────────────

    function resonanceUsdSpot() external view returns (uint256) {
        return _usd(resonance, false);
    }

    function resonanceUsdTwap() external view returns (uint256) {
        return _usd(resonance, true);
    }

    /// The income is native S (address(0)) or wS: both are the base.
    function incomeUsd() external view returns (uint256) {
        return sUsd();
    }

    function tokenUsd(address token) external view returns (uint256) {
        return (_usd(token, true) * PIPS) / _routeKeepPips(base, token);
    }

    // ─────────────────────────── Extra views ───────────────────────────

    /// @notice USD per whole S (1e18), averaged.
    function sUsd() public view returns (uint256) {
        return (ONE * ONE) / _inBase(usd, true);
    }

    function usdSpot(address token) external view returns (uint256) {
        return _usd(token, false);
    }

    function usdTwap(address token) external view returns (uint256) {
        return _usd(token, true);
    }

    function routeKeepPips(address tokenIn, address tokenOut) external view returns (uint256) {
        return _routeKeepPips(tokenIn, tokenOut);
    }

    /// @notice The averaged tick of a token's pool (30 minutes, or the longest the pool has).
    function twapTick(address token) public view returns (int24) {
        Leg storage l = _legs[token];
        if (!l.known) revert UnknownToken(token);
        return _twapTick(l.pool);
    }

    // ─────────────────────────── Internals ───────────────────────────

    function _twapTick(IV3Pool p) internal view returns (int24) {
        uint32[3] memory windows = [WINDOW, 10 minutes, 2 minutes];
        for (uint256 i; i < 3; ++i) {
            uint32[] memory ago = new uint32[](2);
            ago[0] = windows[i];
            try p.observe(ago) returns (int56[] memory c, uint160[] memory) {
                int56 d = c[1] - c[0];
                int56 w = int56(uint56(windows[i]));
                int56 t = d / w;
                if (d < 0 && d % w != 0) t--; // round toward negative infinity, as Uniswap does
                return int24(t);
            } catch {}
        }
        (, int24 tick,,,,,) = p.slot0();
        return tick;
    }

    function _usd(address token, bool twap) internal view returns (uint256 p) {
        uint256 s = sUsd();
        p = (token == address(0) || token == base) ? s : Math.mulDiv(_inBase(token, twap), s, ONE);
        if (p == 0) revert ZeroPrice();
    }

    /// Base (wS) per whole token (1e18), walking the token's chain down to the base.
    function _inBase(address token, bool twap) internal view returns (uint256 p) {
        if (token == base || token == address(0)) return ONE;
        Leg storage l = _legs[token];
        if (!l.known) revert UnknownToken(token);
        uint256 quoteBase = _inBase(l.quote, twap);
        uint8 qDec = l.quote == base ? 18 : _legs[l.quote].decimals;
        uint256 sqrtP;
        if (twap) {
            sqrtP = TickPrice.sqrtPriceAtTick(_twapTick(l.pool));
        } else {
            (uint160 s,,,,,,) = l.pool.slot0();
            sqrtP = s;
        }
        // price of token0 in token1 (raw units) = sqrtP² / 2^192.
        if (l.tokenIs0) {
            p = Math.mulDiv(Math.mulDiv(quoteBase, sqrtP, Q96), sqrtP, Q96);
        } else {
            p = Math.mulDiv(Math.mulDiv(quoteBase, Q96, sqrtP), Q96, sqrtP);
        }
        if (l.decimals >= qDec) p = p * 10 ** (l.decimals - qDec);
        else p = p / 10 ** (qDec - l.decimals);
        if (p == 0) revert ZeroPrice();
    }

    /// Fees on the route tokenIn → tokenOut, the same route the swap adapter takes.
    function _routeKeepPips(address tokenIn, address tokenOut) internal view returns (uint256 keep) {
        keep = PIPS;
        if (tokenIn == address(0)) tokenIn = base;
        if (tokenOut == address(0)) tokenOut = base;
        if (tokenIn == tokenOut) return keep;
        (address[] memory a, uint256 na) = _chain(tokenIn);
        (address[] memory b, uint256 nb) = _chain(tokenOut);
        (uint256 ia, uint256 ib) = _meet(a, na, b, nb);
        for (uint256 i; i < ia; ++i) {
            keep = (keep * (PIPS - _legs[a[i]].pool.fee())) / PIPS;
        }
        for (uint256 j; j < ib; ++j) {
            keep = (keep * (PIPS - _legs[b[j]].pool.fee())) / PIPS;
        }
    }
}
