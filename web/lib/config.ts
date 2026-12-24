// Static facts about ELYSION: five colonies on the inner surface of an orbital ring above
// Elysium, each earning one of Montra's top tokens. $ELYSION launches on Montra; the creator side
// of its pool's fee is the city tax. Contract addresses are filled in after the launch.

/** The game's name, ticker and words for a building. Change them here and the whole site follows.
 *  (The NFT's name "ELYSION" and symbol HOME are strings in src/ElysionNFT.sol.) */
export const GAME = {
  name: "ELYSION",
  /** Shown as $TICKER. */
  ticker: "ELYSION",
  tagline: "Colonies of the ring above Elysium",
  building: "home",
  buildings: "homes",
  /** Social handle of the in-game news account. */
  news: "@oracle.elysion",
  /** The official X account (linked in the header), once there is one. */
  x: null as string | null,
  xHandle: null as string | null,
};
export const TICKER = `$${GAME.ticker}`;

/** A colony on the ring. A colony sets a home's plot, its team in the weekly Games and the token
 *  it earns. (Kept as "District" in code: the contracts call it a district.) */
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

// Index order matches the contracts (Heliopolis 0 … Thalassa 4). Styles are the same three
// shapes everywhere (the NFT draws them): villa, tower (observatory dome), temple.
const STYLES: [string, string, string] = ["Villa", "Tower", "Temple"];
export const DISTRICTS: District[] = [
  { id: 0, city: "Heliopolis", role: "Sunlit terraces around the solar monument", crew: "The Heliads", handle: "@heliads", earns: 0, landmark: "Solar monument", colour: "#c9a96a", light: "#f4ead6", dark: "#8a6d33", styles: STYLES },
  { id: 1, city: "Astropolis", role: "Observatories and astronomical towers", crew: "The Watchers", handle: "@watchers", earns: 2, landmark: "Observatory", colour: "#8e97b8", light: "#e6e8f1", dark: "#5a6287", styles: STYLES },
  { id: 2, city: "Neapolis", role: "Villas, courtyards and the public theatre", crew: "The Chorus", handle: "@chorus", earns: 4, landmark: "Theatre", colour: "#c08f7c", light: "#f3e6e0", dark: "#8a5a47", styles: STYLES },
  { id: 3, city: "Kallipolis", role: "Botanical gardens and sculpture walks", crew: "The Gardeners", handle: "@gardeners", earns: 3, landmark: "Glasshouse", colour: "#7f9f82", light: "#e5eee5", dark: "#4d6b50", styles: STYLES },
  { id: 4, city: "Thalassa", role: "Canals and coastal terraces on the lake", crew: "The Tides", handle: "@tides", earns: 1, landmark: "Lake temple", colour: "#6fa3a8", light: "#e1eff0", dark: "#3f7176", styles: STYLES },
];

/** The token colony `d` earns. */
export function cityToken(d: District): TokenId {
  return d.earns;
}

/** A reward token: one of Montra's top tokens, each earned by one colony. */
export type TokenId = 0 | 1 | 2 | 3 | 4;

export interface RewardToken {
  id: TokenId;
  token: string;
  symbol: string;
  colour: string;
  /** Darker ink for the light theme. */
  colourLight: string;
  tokenAddress: `0x${string}`;
  /** What its Montra pool is paired with (MONTRA and BLOB trade against KNTQ). */
  pair: "HYPE" | "KNTQ";
}

// Order matches the vault's token list. Picked by Juan (Nov 2026).
export const TOKENS: RewardToken[] = [
  { id: 0, token: "MONTRA", symbol: "MONTRA", colour: "#d8c08a", colourLight: "#8a6d33", tokenAddress: "0x063f7cc5339f92a5fd7baf3d22233044fda1f327", pair: "KNTQ" },
  { id: 1, token: "LiquidV", symbol: "LiquidV", colour: "#8fc3c8", colourLight: "#3f7176", tokenAddress: "0xd12609ddb1cd18280c7c14fb2cb5091cfea37f2d", pair: "HYPE" },
  { id: 2, token: "EACCAT", symbol: "EACCAT", colour: "#aab2d2", colourLight: "#5a6287", tokenAddress: "0x32193afd14c53f12c45a4c04eca9f7ba98e3ec71", pair: "HYPE" },
  { id: 3, token: "CHAMELEON", symbol: "CHAMELEON", colour: "#9fbd9f", colourLight: "#4d6b50", tokenAddress: "0xd662d66ec991a3eae4ecbda34327264c53d4cf38", pair: "HYPE" },
  { id: 4, token: "BLOB", symbol: "BLOB", colour: "#d6aa98", colourLight: "#8a5a47", tokenAddress: "0x547a2a9c5af6e4372ead794e80eaf3f42dbbaaac", pair: "KNTQ" },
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
export const LIVE: { vault: `0x${string}` | null; elysion: `0x${string}` | null } = {
  vault: null,
  elysion: null,
};
/** A rehearsal city on Elysium (test token), opened with /?city=rehearsal. None yet. */
export const REHEARSAL: { vault: `0x${string}`; elysion: `0x${string}` } | null = null;
export const ELYSION_ADDRESS = LIVE.elysion;
/** Launch day only: show an empty, closed city instead of the sample-data preview. */
export const PRELAUNCH = false;
/** The city tax is paid in the asset $ELYSION is paired with on Montra: native HYPE. */
export const INCOME = { symbol: "HYPE", tokenAddress: null as `0x${string}` | null };
export const GAS_SYMBOL = "HYPE";
export const MONTRA_URL = "https://montramarkets.xyz";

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
