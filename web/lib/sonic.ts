// Bullshot and the pools on Sonic (read from Bullshot's app and checked on chain, Dec 2026), and the
// minimal ABIs the launch page needs.

import { parseAbi, type Address } from "viem";
import { TOKENS } from "./config";

export const SONIC = {
  /** Wrapped S: the quote of every Bullshot launch and the base of every price chain. */
  ws: "0x039e2fB66102314Ce7b64Ce5Ce3E5183bc94aD38",
  usdc: "0x29219dd400f2Bf60E5a23d13Be72B486D4038894",
  /** Bullshot's Sonic launcher (an upgradeable proxy owned by Bullshot). */
  launcher: "0xa2E7E9560c144bF935F1DD428dc63e7835082A01",
  /** Bullshot's fee collector: holds every launch's Uniswap v3 position; collectAll(token). */
  collector: "0x4FdaeBB368061714478773A6e9107B223f5e868E",
  /** Uniswap v3 factory on Sonic (where Bullshot's pools live; 1% fee tier). */
  uniFactory: "0xcb2436774C3e191c85056d248EF4260ce5f27A9D",
} as const satisfies Record<string, Address>;

/** Bullshot's TokenLaunched event on Sonic: topics[1] is the token. */
export const BULLSHOT_LAUNCHED_TOPIC = "0x61f1eebe27442a95a99d94de30c81be127888456287e5bd9fbb5a6105e1aaad3";

/** The pool each reward token (and USDC, which prices S) trades in: Shadow concentrated
 *  liquidity, the deepest against wS (Dec 2026). wS itself needs no pool (it is the base). */
const POOLS: Record<string, Address> = {
  [SONIC.usdc.toLowerCase()]: "0x324963c267C354c7660Ce8CA3F5f167E05649970", // wS/USDC
  "0x50c42deacd8fc9773493ed674b675be577f2634b": "0xB6d9B069F6B96A507243d501d1a23b3fCCFC85d3", // WETH/wS
  "0xe5da20f15420ad15de0fa650600afc998bbe3955": "0xde861c8Fc9AB78fE00490C5a38813D26e2d09C95", // stS/wS
  "0x3333b97138d4b086720b5ae8a7844b1345a33333": "0x6807A4ff4c87AbdBAF083232136EfF37e9205f12", // SHADOW/wS
};

/** The oracle's and the swap route's legs: $RESONANCE's Bullshot pool, USDC, then each reward token. */
export function legs(resonance: Address, resonancePool: Address): { tokens: Address[]; pools: Address[] } {
  const tokens: Address[] = [resonance, SONIC.usdc];
  const pools: Address[] = [resonancePool, POOLS[SONIC.usdc.toLowerCase()]];
  for (const t of TOKENS) {
    const a = t.tokenAddress.toLowerCase();
    if (a === SONIC.ws.toLowerCase() || a === SONIC.usdc.toLowerCase()) continue;
    const p = POOLS[a];
    if (!p) throw new Error(`No pool configured for ${t.symbol} (web/lib/sonic.ts).`);
    tokens.push(t.tokenAddress);
    pools.push(p);
  }
  return { tokens, pools };
}

export const launcherAbi = parseAbi([
  "struct Params { string name; string symbol; uint256 totalSupply; address quote; uint256 devBuyQuote; uint256 minDevBuyTokens; bytes32 userSalt; uint256 maxLaunchFeeWei; address feeRecipient; }",
  "struct Meta { string image; string banner; string description; string website; string twitter; string telegram; }",
  "function launchWithMeta(Params p, Meta m) payable returns (address token, uint256 tokenId)",
  "function launchFeeWei() view returns (uint256)",
]);

export const uniFactoryAbi = parseAbi(["function getPool(address, address, uint24) view returns (address)"]);
