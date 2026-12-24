# RESONANCE on MONTRA (Elysium) — project brief for Claude Code

This repo (`juanantin/resonance`) is **RESONANCE**: five Greek colonies on the inner surface of an
orbital ring above **Elysium** (chain id 99901, gas in HYPE), launched on **Montra**
(montramarkets.xyz). The name is always written in caps, like the token: RESONANCE, $RESONANCE.
The owner, Juan, is an animation director with little Solidity experience: work autonomously,
explain decisions in plain language, and ask only when a decision is genuinely his.

It is a **total visual revamp of CAPITALE** (`juanantin/capitale-volta`, the Italy version on
Montra): the contracts, tests, keeper and site logic were copied from there (27 Nov 2026) and
renamed; only the world, the art and the interface are new. Related projects, never merged:
`juanantin/capitale-volta` (CAPITALE), `juanantin/vice` (VICE, Miami, launched on Volta),
`juanantin/capitale` (old Base version). **Never push to them from this project.**

RESONANCE is a replica of **Stockopolis ("Stock City")**. **The spec is
`docs/stockopolis-reference.md`. Copy every mechanic in it.** This brief lists what changes.
`docs/DECISIONS.md` logs how ambiguities were resolved. The visual direction is Juan's design
vision (Nov 2026), summarised under "World and look" below.

## What changes vs Stockopolis
| Stockopolis (BNB Chain) | RESONANCE (Elysium) |
|---|---|
| BNB | HYPE: the income asset (native) and gas. KNTQ as the pair is an open question (below) |
| Flap tax token, 1% buy + 1% sell | $RESONANCE launched on Montra (Uniswap v4 pool + Montra's hook, whole supply locked as liquidity). Fee tier 1/2/3/5/10% (Juan's call); 0.4% of each trade to Montra, the creator side to the pool's recipient = the vault = the tax |
| Flap VaultEx + scheduled service | `collectCreatorFees()` (Montra `LaunchHook.claim(poolId, vault)`) + `claimHolderRewards()` + whitelisted swap adapters + keeper bot |
| 4 stock tokens | 5 reward tokens: MONTRA, LiquidV, EACCAT, CHAMELEON, BLOB (Juan) |
| 4 streets, one stock each | 5 colonies, one token each, fixed (no weekly vote) |
| Chainlink / DEX average | Montra pool prices; Montra has no TWAP, so ours must build one (TODO) |
| Beijing time deadline | Sunday 20:00 Rome time (the weekly Games only) |

## Colonies and tokens (Juan, Nov 2026)
Index order matches the contracts and tests.

| # | Colony | Accent | Landmark | Earns | Token address | Pair |
|---|---|---|---|---|---|---|
| 0 | Heliopolis | sun stone #c9a96a | solar monument (obelisk + gold ring) | MONTRA | 0x063f7cc5339f92a5fd7baf3d22233044fda1f327 | KNTQ |
| 1 | Astropolis | dusk slate #8e97b8 | observatory towers + domed tholos | EACCAT | 0x32193afd14c53f12c45a4c04eca9f7ba98e3ec71 | HYPE |
| 2 | Neapolis | terracotta #c08f7c | open-air theatre | BLOB | 0x547a2a9c5af6e4372ead794e80eaf3f42dbbaaac | KNTQ |
| 3 | Kallipolis | sage #7f9f82 | glasshouse + sculpture walk | CHAMELEON | 0xd662d66ec991a3eae4ecbda34327264c53d4cf38 | HYPE |
| 4 | Thalassa | lagoon #6fa3a8 | lake temple + canals | LiquidV | 0xd12609ddb1cd18280c7c14fb2cb5091cfea37f2d | HYPE |

The Akropolis (the Archon's Hall, NFT #0, earns nothing) is the centre. Vault token order:
MONTRA, LiquidV, EACCAT, CHAMELEON, BLOB (0-4); `cityTokens` = [0, 2, 4, 3, 1]. The pairing is a
deploy value (`cityTokens`) and `earns` in `web/lib/config.ts`. MONTRA and BLOB trade against
KNTQ (route HYPE → KNTQ → token); the others against HYPE. In code a colony is still a
"district" (contracts) or `city` (site types) — only the words on screen changed.

## Mechanics (unchanged from CAPITALE)
- **Tax:** 70% buys each colony's token for its homes (split by home count, same value per
  home), 15% the weekly Games pool (bought in the winner's token after the deadline), 15% ops
  (2-of-3 multisig).
- **Buying ("supply runs"):** min order, max per order, one at a time, ≥10 min apart, 4% check
  against the fee-adjusted reference, 6h pause on rejection, 24h idle rest; anyone may call
  `requestBuy()`; fixed BUY_GAS (4M) so a low-gas caller can't cause a rejection.
- **Homes (ResonanceNFT, "RESONANCE" / HOME):** 3,000 + Archon's Hall #0; mint(colony, style,
  inviter, maxPrice); styles 0 Villa, 1 Tower, 2 Temple (permanent); burn to dead; sequential
  numbers; plots nearest the landmark first; transferable; rewards and height follow the NFT;
  invites cosmetic (gold lanterns). Non-upgradeable, no royalties. The on-chain image is a
  small painting: the ring at golden hour, a marble terrace, the home in isometric marble with
  one floor per level (12 drawn), its style's crown in the colony accent (`test/NFTArt.t.sol`
  renders every combination; `ART=true forge test --match-contract NFTArt` writes SVGs to art/).
- **Pricing:** early bird 300 at $40 for 6h; then $52/$68/$88/$120 to #800/#1500/#2300/#3000;
  burn = USD / price; early-bird reference rule; then min(spot, 30-60 min TWAP); max burn.
- **Rewards, holder rewards, height (L1 $0, L2 $5, L3 $20, L4 $50, L5 $100, +1 per $50),
  the Games (street race), lazy settlement, permissions (no backdoor, 48h timelock, NFT and
  vault not upgradeable)** — exactly as in CAPITALE / Stockopolis.

## World and look (Juan's design vision, Nov 2026)
A premium, living orbital civilization, not a crypto dashboard: monumental white marble,
classical architecture with elegant modern villas, cypress and olive, lush green, sunlight,
atmospheric haze, an immense curved horizon. Palette: marble #E7E5DC, olive #647D56,
atmospheric blue #8DA8B7, deep space #14252D, muted gold #C5B28A. Avoid candy colours, toy
proportions, neon, purple gradients, cyberpunk, bulky dashboard cards.
- **The world (`web/lib/world.ts`, PixiJS) is a painted isometric map (Juan, 28 Nov 2026: sprites
  that look alive, "sci-fi meets ancient Greece" from Elysium film stills).** Art style B: pristine
  white marble colonnades and pediments fused with needle spires, sweeping white arches and glass
  lattice domes, crisp cool daylight. Generated with Higgsfield (gpt_image_2_6, transparent PNG):
  30 homes (5 colonies × villa/tower/temple × compact/grand), 6 landmarks, tree sheet, airship,
  clouds, ground texture, and a backdrop of the ring rising into space. Raw files live in
  `assets/gen/` (gitignored); `python3 web/scripts/build-sprites.py` cleans fringes, trims, finds
  anchors, cuts sheets and writes `web/public/world/*.webp` + `manifest.json` (committed). The
  backdrop sits above the land with a baked fade and shows only when zoomed out. Life: trees sway,
  citizens walk the avenues, clouds and their shadows drift, egrets cross, the airship flies in on
  a purchase, homes rise with dust, level-ups bump with sparkles, night relights with window glows.
- **Homes on the map are the chain's homes:** each sits on its plot (`PLOTS`, a fixed grid per
  colony sorted by distance to the landmark, so a state update never reshuffles; homes in 3×3
  blocks with garden lanes, a green belt of groves between colonies so each reads as its own town —
  Juan found the solid carpet of homes confusing, 28 Nov 2026), shaped by its
  style, compact up to level 2 and grand from level 3, growing a little each level; a gold ring under
  the player's homes. New homes rise; a level-up grows a floor with sparks; a
  purchase flies the supply ship to the colony and pulses light there; the Games leader keeps a
  soft gold light on its monument. Decorative motion never fakes financial events.
- **Camera:** world view → colony view (tap a label or terrace) → home close-up (tap a home,
  `?home=N`, `?colony=name`); clock-timed flights; bounded orbit (drag pans, right-drag or two
  fingers rotate, wheel/pinch zoom); "← The whole ring" to return. Reduced-motion respected.
- **Interface (`web/app/globals.css`) follows Juan's reference image (Nov 2026):** smoked olive
  glass (`.glass`) with fine gold edges, gold line icons (`web/components/Icons.tsx`), Cormorant
  Garamond for names and titles, DM Sans for data, a gold gradient for the main action. Layout:
  top left the identity (round emblem, RESONANCE, tagline), chips ($RESONANCE | CA, Montra ↗,
  Elysium ↗) and a stat bar with icons (homes with progress, tax, supply runs, Games leader, mode
  — triple-tap for the test lab); top centre "The Whole Ring" pill (flies back to the world
  view); top right the Night pill and a gold-edged Connect Wallet; left the Oracle panel (emblem
  per event, count badge); right the selected home's card (its NFT painting as a thumbnail, Earns
  chip, Earned/Level/Claimed/Pending/token/Invites/Plot/Owner rows, Manage Home for your own or
  Share for others) or the colony's card, and the dock's pages in the same place; bottom the dock
  (icons + labels) with a gold Found in the middle. Events: a glass notice above the dock plus
  inscriptions rising from the colony or home in 3D (`RingScene.inscribe`). The world: golden
  hour (low warm sun, long shadows, warm haze), gardens of olive and cypress around every home,
  and a soft depth-of-field blur at the screen edges (`.dof`, desktop). Phones: compact header
  with round Night and wallet buttons, scrolling stat bar, the dock along the bottom, cards and
  pages as bottom sheets.
- **Words:** home(s), found (build), supply run / supply ship (purchase), the Games (street
  race), the Oracle (feed), the Laws (white paper), Akropolis / Archon's Hall (Mayor / #0).
- App icon: temple front in the orbit ring on deep blue (`web/scripts/build-icon.mjs`).

## Elysium / Montra facts (verify before launch)
Chain 99901. RPCs: https://rpc.elysium.kinetiq.xyz (Kinetiq/Conduit, CORS, rate-limited; the site's
primary and the keeper's) and https://rpc.montramarkets.xyz (reads; it SENDS only Montra's own
transactions and refuses new contracts, so deploys go through Kinetiq's). rpc.volta.family closed
(Nov 2026). Direct sequencer access is limited; the fallback for sends is Elysium's inbox on
HyperEVM (0xce59f8B65ad41C9DAE4c07A0571a39824bD92cff, `sendL2Message(0x04 ++ signedTx)`); Montra registry 0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7,
launch hook 0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec, PoolManager
0xe2e105d3f7209a9da11f83ccf3e7398a753823f1, KNTQ 0xe45a355d…acf0 (full address in Montra's config
API https://api.montramarkets.xyz/api/config). Fees claimed with `LaunchHook.claim(poolId, to)`;
recipient set at launch or via `updateRecipient`. Holder rewards via the token's
`claimRewards()`. Docs: https://montramarkets.xyz/llms-full.txt.

## Build order (status)
1. Contracts + tests — done (103 tests incl. fuzz, invariants and the NFT art).
2. Price oracle — done: `src/montra/MontraOracle.sol`. Montra has no price history, so `poke()`
   (anyone; keeper every run, ≥1 min apart) records each pool's tick, clamped to 150 ticks/min
   since the last record and 3,000 per step; 30-minute averages from those records (a record
   weighs only until the next, so a same-tx push weighs nothing). Pools (`PoolLegs`): Montra
   tokens from `token.poolId()` + `hook.poolKey`; plain v4 pools HYPE/KNTQ (0.3%, tick 60) and
   HYPE/USDC (0.3%, tick 60; USDC 0xb47c…0B65 = $1 gives HYPE/USD). `tokenUsd` includes the
   route's fees (hook part + LP fee from slot0) so the 4% band measures slippage only.
3. Swap adapter — done: `src/montra/MontraSwapAdapter.sol` (VICE's direct PoolManager swaps):
   HYPE → LiquidV/EACCAT/CHAMELEON one hop; HYPE → KNTQ → MONTRA/BLOB.
   Fork tests `test/fork/MontraFork.t.sol` (launch a token on Montra in the fork, prices, buys
   within 0.1% of reference, clamping, a whole city): `ELYSIUM_RPC=https://rpc.elysium.kinetiq.xyz
   forge test --match-path 'test/fork/*' --rpc-url $ELYSIUM_RPC --fork-retries 10 --fork-retry-backoff 3000`.
4. Keeper — ported (`keeper/keeper.mjs`, env `RESONANCE_VAULT`; dry-run checked on a local ring).
5. Frontend — done: the 3D ring, HUD, preview with sample data, hidden test lab (triple-tap
   the "Sample data" chip), live mode (`LIVE` / `PRELAUNCH` in `web/lib/config.ts`).
   Rehearsed on a local anvil fork of the flow (27 Nov 2026): deploy, fees, five-token buys,
   per-colony rewards, low-gas refusal, live site reading the chain, cards, Treasury buttons,
   share link, keeper.
6. Launch page `/launch` (`web/lib/launch.ts`, `web/components/Launch.tsx`, addresses in
   `web/lib/montra.ts`) — done and rehearsed on an anvil fork 29 Nov 2026 (launch token, 12
   steps, handover via `updateRecipient`, a home founded through the site, keeper collect + buy).
   Juan launches the token on montramarkets.xyz with creator route "Your wallet", then /launch
   deploys the city and hands the stream to the vault (unclaimed fees move with it). Timelock
   delay is an input (48h real, 1h test; the snippet says REHEARSAL under 48h).
   Next: Juan's test launch, following `TEST-LAUNCH.md`; then the real launch, only with his go.

## Open questions
- Pair $RESONANCE with HYPE (as built; tested) or KNTQ (Juan leaned to KNTQ): with KNTQ the vault's
  income is an ERC-20 (supported), MONTRA/BLOB become one hop, EACCAT/CHAMELEON/LiquidV two hops
  via HYPE, and HYPE holder rewards would need a swap to KNTQ.
- Fee tier and anti-snipe; buy sizes vs Montra's small pools; audit (ask Juan); X account;
  domain / Vercel project for this repo.

## Toolchain notes (cloud sessions)
- Foundry from npm with a solc-js shim (`. /home/user/tools/env.sh`); OZ v5.4.0 and forge-std are
  submodules (`git submodule update --init`). After contract changes: `forge build`, then
  `node web/scripts/export-contracts.mjs`.
- `npm run build` in `web/` may stop once with a Next.js security-upgrade notice; running it
  again completes. Ask Juan before running Next's upgrade command.
- Screenshots of the 3D ring in Playwright: launch Chromium with
  `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` and wait ~10 s
  (software rendering is slow; flights are clock-timed so they still arrive).

## Rules
- Never ask for, print or store private keys or seed phrases. Use a gitignored `.env` or a
  browser/hardware wallet.
- Never deploy to mainnet or send real funds without Juan's explicit confirmation.
- Recommend a professional audit before mainnet; tests do not replace it.
- Invites stay cosmetic. Never add profit-sharing referrals.
- Don't copy Elysium's own logo or brand as the product's; RESONANCE has its own mark.
- Never push to `juanantin/capitale-volta`, `juanantin/vice` or `juanantin/capitale`.
