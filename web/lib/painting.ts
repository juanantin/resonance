// The NFT's painting (the same image wallets and marketplaces show): one per colony, style and
// size (compact up to level 2, grand from level 3), on the ring at daylight. Site copies are
// small WebPs in public/nft/art; the full PNGs are uploaded to IPFS (see nft/README.md).

const COLONY = ["helio", "astro", "nea", "kalli", "thal"];
const STYLE = ["villa", "tower", "temple"];

export function paintingKey(id: number, colony: number, style: number, level: number): string {
  if (id === 0) return "akro";
  return `${COLONY[colony]}-${STYLE[style]}-${level <= 2 ? "s" : "l"}`;
}

export function paintingUrl(a: { id: number; colony: number; style: number; level: number; invites?: number; earlyBird?: boolean }): string {
  return `/nft/art/${paintingKey(a.id, a.colony, a.style, a.level)}.webp`;
}
