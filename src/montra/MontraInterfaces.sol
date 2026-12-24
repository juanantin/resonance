// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Minimal interfaces for Uniswap v4 (as deployed on Elysium) and Montra's contracts, written from
// Montra's published ABIs (montramarkets.xyz/docs/abis.json, Nov 2026). Only what RESONANCE needs.

/// Uniswap v4 pool key. Currencies are sorted; address(0) is the native coin (HYPE).
struct PoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

struct SwapParams {
    bool zeroForOne;
    /// Negative = exact input, positive = exact output.
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

interface IPoolManager {
    function unlock(bytes calldata data) external returns (bytes memory);
    /// Returns a packed BalanceDelta: amount0 in the high 128 bits, amount1 in the low 128 bits,
    /// from the caller's point of view (negative = the caller owes, positive = owed to the caller).
    function swap(PoolKey memory key, SwapParams memory params, bytes calldata hookData) external returns (int256);
    function sync(address currency) external;
    function settle() external payable returns (uint256);
    function take(address currency, address to, uint256 amount) external;
    function extsload(bytes32 slot) external view returns (bytes32);
}

interface IUnlockCallback {
    function unlockCallback(bytes calldata data) external returns (bytes memory);
}

/// Montra's LaunchHook: every Montra pool's hook. Fees in pips (1e6 = 100%).
interface IMontraLaunchHook {
    function poolKey(bytes32 poolId) external view returns (PoolKey memory);
    /// What a buy of the launched token pays this second (higher inside an anti-snipe window).
    function currentBuyFeeRate(bytes32 poolId) external view returns (uint256);
    /// The pool's total fee (what a sale pays); the address argument is ignored.
    function currentFeeRate(bytes32 poolId, address) external view returns (uint256);
    function recipientOf(bytes32 poolId) external view returns (address);
    function quoteOf(bytes32 poolId) external view returns (address);
    function updateRecipient(bytes32 poolId, address newRecipient) external;
    function claim(bytes32 poolId, address to) external returns (uint256);
}

/// A Montra launch token (an ERC-20 with its pool id).
interface IMontraLaunchToken {
    function poolId() external view returns (bytes32);
    function hook() external view returns (address);
}

library PoolIdLib {
    function toId(PoolKey memory key) internal pure returns (bytes32) {
        return keccak256(abi.encode(key));
    }
}
