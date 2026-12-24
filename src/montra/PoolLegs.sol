// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {IMontraLaunchHook, IMontraLaunchToken, IPoolManager, PoolIdLib, PoolKey} from "./MontraInterfaces.sol";

/// @title PoolLegs
/// @notice The pools RESONANCE prices and trades through, fixed at deployment. Each token has one
///         "leg": the Uniswap v4 pool it trades in against its quote, which is HYPE (the native
///         coin, address(0)) or another token with its own leg. Chains end at HYPE:
///           $RESONANCE → HYPE, LiquidV/EACCAT/CHAMELEON → HYPE (their Montra pools),
///           MONTRA/BLOB → KNTQ (Montra pools) → HYPE (KNTQ's plain Uniswap v4 pool),
///           USDC → HYPE (the plain HYPE/USDC pool, which gives HYPE its dollar price).
///         Montra tokens' pools are read from Montra itself (`token.poolId()`, `hook.poolKey`);
///         the other pools are named at deployment and must have no hook.
abstract contract PoolLegs {
    uint256 internal constant MAX_DEPTH = 3;
    uint256 internal constant PIPS = 1_000_000;
    bytes32 internal constant POOLS_SLOT = bytes32(uint256(6)); // Uniswap v4 PoolManager `_pools`

    IPoolManager public immutable poolManager;
    IMontraLaunchHook public immutable montraHook;

    struct Leg {
        PoolKey key;
        bytes32 id;
        address quote; // address(0) = HYPE
        bool tokenIs0;
        bool montra; // a Montra pool (fees from the hook) or a plain pool (static fee)
        uint8 decimals;
        bool known;
    }

    mapping(address => Leg) internal _legs;
    address[] internal _legTokens;

    error UnknownToken(address token);
    error BadConfig();
    error ZeroPrice();

    constructor(
        IPoolManager poolManager_,
        IMontraLaunchHook montraHook_,
        address[] memory montraTokens,
        address[] memory plainTokens,
        PoolKey[] memory plainKeys
    ) {
        poolManager = poolManager_;
        montraHook = montraHook_;
        if (plainTokens.length != plainKeys.length) revert BadConfig();
        for (uint256 i; i < montraTokens.length; ++i) {
            address t = montraTokens[i];
            bytes32 id = IMontraLaunchToken(t).poolId();
            PoolKey memory k = montraHook_.poolKey(id);
            if (k.hooks != address(montraHook_) || PoolIdLib.toId(k) != id) revert BadConfig();
            _addLeg(t, k, true);
        }
        for (uint256 i; i < plainTokens.length; ++i) {
            if (plainKeys[i].hooks != address(0)) revert BadConfig();
            _addLeg(plainTokens[i], plainKeys[i], false);
        }
        // Every chain must reach HYPE through known legs.
        for (uint256 i; i < _legTokens.length; ++i) {
            _chain(_legTokens[i]);
        }
    }

    function _addLeg(address t, PoolKey memory k, bool montra) private {
        if (t == address(0) || _legs[t].known) revert BadConfig();
        if (k.currency0 != t && k.currency1 != t) revert BadConfig();
        Leg storage l = _legs[t];
        l.key = k;
        l.id = PoolIdLib.toId(k);
        l.tokenIs0 = k.currency0 == t;
        l.quote = l.tokenIs0 ? k.currency1 : k.currency0;
        l.montra = montra;
        l.decimals = IERC20Metadata(t).decimals();
        l.known = true;
        _legTokens.push(t);
    }

    // ─────────────────────────── Views ───────────────────────────

    function legOf(address token) external view returns (Leg memory) {
        return _legs[token];
    }

    function legTokens() external view returns (address[] memory) {
        return _legTokens;
    }

    // ─────────────────────────── Internals ───────────────────────────

    /// `token`, its quote, its quote's quote... down to (not including) HYPE.
    function _chain(address token) internal view returns (address[] memory path, uint256 n) {
        path = new address[](MAX_DEPTH);
        address t = token;
        while (t != address(0)) {
            if (!_legs[t].known || n == MAX_DEPTH) revert UnknownToken(t);
            path[n++] = t;
            t = _legs[t].quote;
        }
    }

    /// Where `tokenIn`'s and `tokenOut`'s chains meet: sell `ia` legs down tokenIn's chain, then
    /// buy `ib` legs up tokenOut's chain.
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

    /// The pool's slot0: price, tick and the LP fee in force (pips).
    function _slot0(bytes32 id) internal view returns (uint160 sqrtP, int24 tick, uint24 lpFee) {
        bytes32 slot = keccak256(abi.encodePacked(id, POOLS_SLOT));
        uint256 data = uint256(poolManager.extsload(slot));
        sqrtP = uint160(data);
        tick = int24(int256(data >> 160));
        lpFee = uint24(data >> 208);
        if (sqrtP == 0) revert ZeroPrice();
    }

    /// Share of the value (pips) that survives one hop's fees. Montra's hook takes its part
    /// (the rate less the LP fee) on the quote leg and the pool charges the LP fee: the two
    /// compound. A plain pool charges its LP fee only.
    function _keepPips(Leg storage l, bool buyingToken) internal view returns (uint256) {
        (,, uint24 lp) = _slot0(l.id);
        uint256 hookPart;
        if (l.montra) {
            uint256 rate = buyingToken ? montraHook.currentBuyFeeRate(l.id) : montraHook.currentFeeRate(l.id, address(0));
            hookPart = rate > lp ? rate - lp : 0;
        }
        return ((PIPS - hookPart) * (PIPS - lp)) / PIPS;
    }
}
