// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IResonanceOracle} from "../interfaces/IResonanceOracle.sol";
import {TickPrice} from "./TickPrice.sol";
import {IMontraLaunchHook, IPoolManager, PoolKey} from "./MontraInterfaces.sol";
import {PoolLegs} from "./PoolLegs.sol";

/// @title MontraOracle
/// @notice USD prices for RESONANCE on Elysium, read from the pools in `PoolLegs`.
///
///         Montra's pools have no price history of their own, so this contract keeps one:
///         `poke()` (anyone; the keeper calls it every run) records each pool's current tick,
///         and the time-weighted average over the last 30 minutes is computed from those
///         records. Two rules keep a price pushed around for a moment out of it:
///         - a record can move at most 150 ticks (~1.5%) per minute since the last one, and at
///           most 3,000 ticks (~35%) in one step;
///         - a record only counts for the time until the next one, so a price pushed, recorded
///           and pulled back inside one transaction weighs nothing.
///
///         HYPE's dollar price comes from the HYPE/USDC pool the same way (USDC = $1).
///         "spot" prices use the pools' current price but still HYPE's averaged dollar price.
///
///         `tokenUsd(token)` is the reference cost of buying the token with HYPE: the average
///         price raised by the fees on the route (Montra's hook fee and any LP fee, each hop),
///         so the vault's 4% check measures slippage and price impact only.
///
///         No owner, nothing configurable after deployment. The vault and pricing contracts can
///         switch to a new oracle through their 48-hour timelock.
contract MontraOracle is PoolLegs, IResonanceOracle {
    uint256 internal constant ONE = 1e18;
    uint256 internal constant Q96 = 2 ** 96;

    uint256 public constant WINDOW = 30 minutes;
    uint256 public constant POKE_INTERVAL = 1 minutes;
    int256 public constant TICKS_PER_MINUTE = 150;
    int256 public constant MAX_STEP_TICKS = 3000;
    uint256 internal constant RING = 64;

    address public immutable resonance;
    /// The vault's income asset (HYPE, address(0)).
    address public immutable income;
    /// A dollar stablecoin with a leg to HYPE (USDC). Its price is taken as $1.
    address public immutable usd;

    struct Obs {
        uint32 time;
        int56 cum; // tick × seconds, summed
    }

    struct Track {
        int24 tick; // the recorded (clamped) tick
        uint32 time; // when it was recorded
        int56 cum; // tick × seconds up to `time`
        uint8 head; // ring index of the newest record
        uint8 count;
        Obs[RING] ring;
    }

    mapping(address => Track) internal _tracks;
    uint256 public lastPoke;

    event Poked(uint256 at);

    error TooSoon();

    /// @param montraTokens tokens trading in Montra pools: $RESONANCE and the reward tokens.
    /// @param plainTokens tokens trading in plain Uniswap v4 pools: KNTQ and USDC.
    /// @param plainKeys their pools (no hook).
    constructor(
        IPoolManager poolManager_,
        IMontraLaunchHook montraHook_,
        address[] memory montraTokens,
        address[] memory plainTokens,
        PoolKey[] memory plainKeys,
        address resonance_,
        address income_,
        address usd_
    ) PoolLegs(poolManager_, montraHook_, montraTokens, plainTokens, plainKeys) {
        if (!_legs[resonance_].known || !_legs[usd_].known) revert BadConfig();
        if (income_ != address(0) && !_legs[income_].known) revert BadConfig();
        resonance = resonance_;
        income = income_;
        usd = usd_;
        // First record: the price now, as it is.
        for (uint256 i; i < _legTokens.length; ++i) {
            Track storage t = _tracks[_legTokens[i]];
            (, int24 tick,) = _slot0(_legs[_legTokens[i]].id);
            t.tick = tick;
            t.time = uint32(block.timestamp);
            t.ring[0] = Obs(uint32(block.timestamp), 0);
            t.count = 1;
        }
        lastPoke = block.timestamp;
        emit Poked(block.timestamp);
    }

    // ─────────────────────────── Records ───────────────────────────

    /// @notice Record every pool's price (clamped). Anyone may call, at most once a minute.
    function poke() external {
        if (block.timestamp < lastPoke + POKE_INTERVAL) revert TooSoon();
        uint256 n = _legTokens.length;
        for (uint256 i; i < n; ++i) {
            address token = _legTokens[i];
            Track storage t = _tracks[token];
            (, int24 spot,) = _slot0(_legs[token].id);
            uint256 dt = block.timestamp - t.time;
            int56 cum = t.cum + int56(t.tick) * int56(uint56(dt));
            int256 step = int256(dt / 60) * TICKS_PER_MINUTE;
            if (step > MAX_STEP_TICKS) step = MAX_STEP_TICKS;
            int256 next = int256(spot);
            if (next > int256(t.tick) + step) next = int256(t.tick) + step;
            if (next < int256(t.tick) - step) next = int256(t.tick) - step;
            t.tick = int24(next);
            t.time = uint32(block.timestamp);
            t.cum = cum;
            uint8 h = uint8((uint256(t.head) + 1) % RING);
            t.ring[h] = Obs(uint32(block.timestamp), cum);
            t.head = h;
            if (t.count < RING) t.count += 1;
        }
        lastPoke = block.timestamp;
        emit Poked(block.timestamp);
    }

    /// @notice The averaged tick of a token's pool over the last 30 minutes (or since deployment).
    function twapTick(address token) public view returns (int24) {
        if (!_legs[token].known) revert UnknownToken(token);
        Track storage t = _tracks[token];
        uint256 nowT = block.timestamp;
        if (nowT == t.time && t.count == 1) return t.tick;
        int56 cumNow = t.cum + int56(t.tick) * int56(uint56(nowT - t.time));
        uint256 target = nowT > WINDOW ? nowT - WINDOW : 0;
        // Newest record at or before the window's start; else the oldest one kept.
        Obs memory o = t.ring[t.count < RING ? 0 : (uint256(t.head) + 1) % RING];
        for (uint256 k; k < t.count; ++k) {
            Obs memory c = t.ring[(uint256(t.head) + RING - k) % RING];
            if (c.time <= target) {
                o = c;
                break;
            }
        }
        if (o.time >= nowT) return t.tick;
        int256 avg = int256(cumNow - o.cum) / int256(nowT - o.time);
        // Round toward negative infinity, as Uniswap does.
        if (int256(cumNow - o.cum) < 0 && int256(cumNow - o.cum) % int256(nowT - o.time) != 0) avg -= 1;
        return int24(avg);
    }

    /// @notice The last recorded (clamped) tick, when it was recorded and the pool's tick now.
    function track(address token) external view returns (int24 recorded, uint32 at, int24 spot) {
        Track storage t = _tracks[token];
        (, spot,) = _slot0(_legs[token].id);
        return (t.tick, t.time, spot);
    }

    // ─────────────────────────── IResonanceOracle ───────────────────────────

    function resonanceUsdSpot() external view returns (uint256) {
        return _usd(resonance, false);
    }

    function resonanceUsdTwap() external view returns (uint256) {
        return _usd(resonance, true);
    }

    function incomeUsd() external view returns (uint256) {
        return _usd(income, true);
    }

    function tokenUsd(address token) external view returns (uint256) {
        return (_usd(token, true) * PIPS) / _routeKeepPips(income, token);
    }

    // ─────────────────────────── Extra views ───────────────────────────

    /// @notice USD per whole HYPE (1e18), averaged.
    function hypeUsd() public view returns (uint256) {
        return (ONE * ONE) / _hype(usd, true);
    }

    function usdSpot(address token) external view returns (uint256) {
        return _usd(token, false);
    }

    function usdTwap(address token) external view returns (uint256) {
        return _usd(token, true);
    }

    /// @notice Share (pips) of the value that survives the fees buying `tokenOut` with `tokenIn`.
    function routeKeepPips(address tokenIn, address tokenOut) external view returns (uint256) {
        return _routeKeepPips(tokenIn, tokenOut);
    }

    // ─────────────────────────── Internals ───────────────────────────

    /// USD per whole token (1e18).
    function _usd(address token, bool twap) internal view returns (uint256 p) {
        p = token == address(0) ? hypeUsd() : Math.mulDiv(_hype(token, twap), hypeUsd(), ONE);
        if (p == 0) revert ZeroPrice();
    }

    /// HYPE per whole token (1e18), walking the token's chain down to HYPE.
    function _hype(address token, bool twap) internal view returns (uint256 p) {
        if (token == address(0)) return ONE;
        Leg storage l = _legs[token];
        if (!l.known) revert UnknownToken(token);
        uint256 quoteHype = _hype(l.quote, twap);
        uint8 qDec = l.quote == address(0) ? 18 : _legs[l.quote].decimals;
        uint256 sqrtP;
        if (twap) {
            sqrtP = TickPrice.sqrtPriceAtTick(twapTick(token));
        } else {
            (uint160 s,,) = _slot0(l.id);
            sqrtP = s;
        }
        // price1per0 (raw units) = sqrtP² / 2^192.
        if (l.tokenIs0) {
            p = Math.mulDiv(Math.mulDiv(quoteHype, sqrtP, Q96), sqrtP, Q96);
        } else {
            p = Math.mulDiv(Math.mulDiv(quoteHype, Q96, sqrtP), Q96, sqrtP);
        }
        // Raw-unit ratio to whole-unit prices.
        if (l.decimals >= qDec) p = p * 10 ** (l.decimals - qDec);
        else p = p / 10 ** (qDec - l.decimals);
        if (p == 0) revert ZeroPrice();
    }

    /// Fees on the route tokenIn → tokenOut, the same route the swap adapter takes.
    function _routeKeepPips(address tokenIn, address tokenOut) internal view returns (uint256 keep) {
        keep = PIPS;
        if (tokenIn == tokenOut) return keep;
        (address[] memory a, uint256 na) = _chain(tokenIn);
        (address[] memory b, uint256 nb) = _chain(tokenOut);
        (uint256 ia, uint256 ib) = _meet(a, na, b, nb);
        for (uint256 i; i < ia; ++i) {
            keep = (keep * _keepPips(_legs[a[i]], false)) / PIPS;
        }
        for (uint256 j; j < ib; ++j) {
            keep = (keep * _keepPips(_legs[b[j]], true)) / PIPS;
        }
    }
}
