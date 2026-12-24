// Montra and Uniswap v4 on Elysium (from montramarkets.xyz/docs and its config API, checked on
// chain 29 Nov 2026), the pools ELYSION prices through, and the minimal ABIs the launch page needs.

import { parseAbi, zeroAddress, type Address } from "viem";
import { TOKENS } from "./config";

export const MONTRA = {
  registry: "0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7",
  factory: "0x38D3ef3A06D18fA3286Fb5dEAfe611be725fcD15",
  hook: "0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC",
  poolManager: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1",
  kntq: "0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0",
  usdc: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65",
} as const satisfies Record<string, Address>;

/** Plain Uniswap v4 pools (no hook): KNTQ's market (MONTRA and BLOB trade against KNTQ) and the
 *  HYPE/USDC pool that gives HYPE its dollar price. The deepest of each pair on Elysium. */
export const PLAIN_LEGS = {
  tokens: [MONTRA.kntq, MONTRA.usdc] as Address[],
  keys: [
    { currency0: zeroAddress, currency1: MONTRA.kntq, fee: 3000, tickSpacing: 60, hooks: zeroAddress },
    { currency0: zeroAddress, currency1: MONTRA.usdc, fee: 3000, tickSpacing: 60, hooks: zeroAddress },
  ],
};

/** Montra tokens the oracle and the swap route read: $ELYSION first, then the reward tokens. */
export const montraLegTokens = (elysion: Address): Address[] => [elysion, ...TOKENS.map((t) => t.tokenAddress as Address)];

export const hookAbi = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "function poolKey(bytes32 poolId) view returns (PoolKey)",
  "function recipientOf(bytes32 poolId) view returns (address)",
  "function quoteOf(bytes32 poolId) view returns (address)",
  "function currentFeeRate(bytes32 poolId, address) view returns (uint256)",
  "function currentBuyFeeRate(bytes32 poolId) view returns (uint256)",
  "function pendingCreator(bytes32 poolId) view returns (uint256)",
  "function updateRecipient(bytes32 poolId, address newRecipient)",
]);

export const launchTokenAbi = parseAbi([
  "function poolId() view returns (bytes32)",
  "function hook() view returns (address)",
  "function symbol() view returns (string)",
  "function name() view returns (string)",
]);
