// Static facts about RESONANCE: a city on Sonic built along sound-wave rings around the Core.
// Five districts, each earning one token. $RESONANCE launches on Bullshot (Uniswap v3 pool, 1%
// fee); the creator's 0.6% of every trade is the city tax, paid in S. Contract addresses are
// filled in after the launch.

/** The game's name, ticker and words for a building. Change them here and the whole site follows.
 *  (The NFT's name "RESONANCE" and symbol TOWER are strings in src/ResonanceNFT.sol.) */
export const GAME = {
  name: "RESONANCE",
  /** Shown as $TICKER. */
  ticker: "RESONANCE",
  tagline: "A city that runs at the speed of Sonic",
  building: "tower",
  buildings: "towers",
  /** Social handle of the in-game news account. */
  news: "@livewire.resonance",
  /** The official X account (linked in the header), once there is one. */
  x: null as string | null,
  xHandle: null as string | null,
};
export const TICKER = `$${GAME.ticker}`;

/** A district of the city. It sets a tower's plot, its team in the weekly Race and the token it
 *  earns. (Kept as "District" in code; the site types call it `city`.) */
export type DistrictId = 0 | 1 | 2 | 3 | 4;

export interface District {
  id: DistrictId;
  /** The colony's name. */
  city: string;
  role: string;
  landmark: string;
  /** Muted accent (roofs, domes, pediments), the same as the NFT image. */
  colour: string;
  light: string;
  dark: string;
  styles: [string, string, string];
  /** The token this colony's homes earn (fixed at deploy, `cityTokens`). */
  earns: TokenId;
  /** The colony's guild and its handle (Oracle posts). */
  crew: string;
  handle: string;
}

// Index order matches the contracts (Velocity 0 ... Frequency 4). Styles are the same three
// shapes everywhere: spire, stack, dome.
const STYLES: [string, string, string] = ["Spire", "Stack", "Dome"];
export const DISTRICTS: District[] = [
  { id: 0, city: "Velocity", role: "The fast lane: light trails and racing spires", crew: "The Racers", handle: "@racers", earns: 4, landmark: "Launch tower", colour: "#ff7a3d", light: "#ffe2d4", dark: "#a8431a", styles: STYLES },
  { id: 1, city: "Echo", role: "Glass towers that answer every block", crew: "The Echoes", handle: "@echoes", earns: 1, landmark: "Mirror dome", colour: "#8fd3ff", light: "#e1f4ff", dark: "#2f7fae", styles: STYLES },
  { id: 2, city: "Harmonic", role: "Warm stacks tuned to the same note", crew: "The Choir", handle: "@choir", earns: 2, landmark: "Tuning fork", colour: "#ffb36b", light: "#fff0de", dark: "#a8641f", styles: STYLES },
  { id: 3, city: "Pulse", role: "The heartbeat district by the Core", crew: "The Pulse", handle: "@pulse", earns: 0, landmark: "Beacon", colour: "#3d8bff", light: "#dde9ff", dark: "#1f4fa8", styles: STYLES },
  { id: 4, city: "Frequency", role: "Antennas tuned to the far bands", crew: "The Signal", handle: "@signal", earns: 3, landmark: "Antenna array", colour: "#c7a6ff", light: "#efe6ff", dark: "#6b4fae", styles: STYLES },
];

/** The token district `d` earns. */
export function cityToken(d: District): TokenId {
  return d.earns;
}

/** A reward token, each earned by one district. */
export type TokenId = 0 | 1 | 2 | 3 | 4;

export interface RewardToken {
  id: TokenId;
  token: string;
  symbol: string;
  colour: string;
  /** Darker ink for the light theme. */
  colourLight: string;
  tokenAddress: `0x${string}`;
  /** Its pool (Shadow concentrated liquidity) is against wS or USDC. */
  pair: "S" | "USDC";
}

// Order matches the vault's token list. PLACEHOLDERS until Juan picks the five (Dec 2026): the
// Sonic tokens with the deepest concentrated-liquidity pools against wS. wS is kept as S.
export const TOKENS: RewardToken[] = [
  { id: 0, token: "S", symbol: "wS", colour: "#eef2fb", colourLight: "#3b4256", tokenAddress: "0x039e2fB66102314Ce7b64Ce5Ce3E5183bc94aD38", pair: "S" },
  { id: 1, token: "USDC", symbol: "USDC", colour: "#6aa8ff", colourLight: "#1f5fbf", tokenAddress: "0x29219dd400f2Bf60E5a23d13Be72B486D4038894", pair: "S" },
  { id: 2, token: "WETH", symbol: "WETH", colour: "#a8b4ff", colourLight: "#4a57b8", tokenAddress: "0x50c42dEAcD8Fc9773493ED674b675bE577f2634b", pair: "S" },
  { id: 3, token: "stS", symbol: "stS", colour: "#7fe3d0", colourLight: "#1f8a76", tokenAddress: "0xE5DA20F15420aD15DE0fa650600aFc998bbE3955", pair: "S" },
  { id: 4, token: "SHADOW", symbol: "SHADOW", colour: "#ffb36b", colourLight: "#a8641f", tokenAddress: "0x3333b97138D4b086720b5aE8A7844b1345a33333", pair: "S" },
];

export const MAX_BUILDINGS = 3000;
export const EARLY_BIRD_UNITS = 300;
export const EARLY_BIRD_USD = 40;
export const TIERS = [
  { upTo: 800, usd: 52 },
  { upTo: 1500, usd: 68 },
  { upTo: 2300, usd: 88 },
  { upTo: 3000, usd: 120 },
];

/** The real city, filled in after the launch. While `vault` is null the site shows the preview
 *  with sample data (or, with PRELAUNCH, an empty closed city). */
export const LIVE: { vault: `0x${string}` | null; resonance: `0x${string}` | null } = {
  vault: null,
  resonance: null,
};
/** A rehearsal city on Sonic (test token), opened with /?city=rehearsal. None yet. */
export const REHEARSAL: { vault: `0x${string}`; resonance: `0x${string}` } | null = null;
export const RESONANCE_ADDRESS = LIVE.resonance;
/** Launch day only: show an empty, closed city instead of the sample-data preview. */
export const PRELAUNCH = false;
/** The city tax: the creator's share of $RESONANCE's fees, collected as wS and unwrapped to S. */
export const INCOME = { symbol: "S", tokenAddress: null as `0x${string}` | null };
export const GAS_SYMBOL = "S";
export const LAUNCHPAD = { name: "Bullshot", url: "https://pad.bullshot.io" };

export function usdForBuilding(id: number, earlyBird: boolean): number {
  if (earlyBird && id <= EARLY_BIRD_UNITS) return EARLY_BIRD_USD;
  return (TIERS.find((t) => id <= t.upTo) ?? TIERS[TIERS.length - 1]).usd;
}

/** L1 $0, L2 $5, L3 $20, L4 $50, L5 $100, then +1 per extra $50 (same rule as the vault). */
export function levelForUsd(usd: number): number {
  if (usd < 5) return 1;
  if (usd < 20) return 2;
  if (usd < 50) return 3;
  if (usd < 100) return 4;
  return 5 + Math.floor((usd - 100) / 50);
}

export function usdForNextLevel(level: number): number {
  return [0, 5, 20, 50, 100][level] ?? 100 + (level - 4) * 50;
}
