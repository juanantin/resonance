# RESONANCE on BULLSHOT (Sonic) — project brief for Claude Code

This repo (`juanantin/resonance`) is **RESONANCE**: a city on **Sonic** (chain id 146, gas in S)
whose five districts grow along sound-wave ring roads around the Core, launched on **Bullshot**
(pad.bullshot.io). The name is always written in caps, like the token: RESONANCE, $RESONANCE.
The owner, Juan, is an animation director with little Solidity experience: work autonomously,
explain decisions in plain language, and ask only when a decision is genuinely his.

It is a **copy of ELYSION** (`juanantin/elysion`, the Greek colonies on Montra / Elysium): the
contracts, tests, keeper and site logic were copied from there (24 Dec 2026) and renamed; the
chain, the launchpad integration, the price oracle, the swap route, the world and the interface
are new. Related projects, never merged: `juanantin/elysion` (ELYSION), `juanantin/capitale-volta`
(CAPITALE), `juanantin/vice` (VICE), `juanantin/capitale` (old Base version). **Never push to them
from this project.**

RESONANCE is a replica of **Stockopolis ("Stock City")**. **The spec is
`docs/stockopolis-reference.md`. Copy every mechanic in it.** This brief lists what changes.
`docs/DECISIONS.md` logs how ambiguities were resolved.

## What changes vs Stockopolis
| Stockopolis (BNB Chain) | RESONANCE (Sonic) |
|---|---|
| BNB | S: the income asset (native) and gas |
| Flap tax token, 1% buy + 1% sell | $RESONANCE launched on Bullshot: a Uniswap v3 pool against wS, 1% fee; 0.6% of every trade to the token's fee recipient (the city), 0.4% to Bullshot |
| Flap VaultEx + scheduled service | `BullshotRelay` is the fee recipient named at launch; the vault's `collectCreatorFees()` calls `relay.collectAll(token)` → Bullshot's collector pays wS (unwrapped to S, the tax) and $RESONANCE (burned); keeper bot |
| 4 stock tokens | 5 reward tokens, PLACEHOLDERS until Juan picks: S (wS, kept), USDC, WETH, stS, SHADOW |
| 4 streets, one stock each | 5 districts, one token each, fixed (no weekly vote) |
| Chainlink / DEX average | The pools' own history: Uniswap v3 / Shadow `observe()`, 30-minute TWAP |
| Beijing time deadline | Sunday 20:00 Rome time (the weekly Race only) |

## Districts and tokens
Index order matches the contracts and tests.

| # | District | Colour | Landmark | Earns (placeholder) |
|---|---|---|---|---|
| 0 | Velocity | orange #ff7a3d | launch tower | SHADOW |
| 1 | Echo | ice #8fd3ff | mirror dome | USDC |
| 2 | Harmonic | warm #ffb36b | tuning fork | WETH |
| 3 | Pulse | blue #3d8bff | beacon | S (wS) |
| 4 | Frequency | violet #c7a6ff | antenna array | stS |

The Core (NFT #0, earns nothing) is the centre. Vault token order: wS, USDC, WETH, stS, SHADOW
(0-4); `cityTokens` = [4, 1, 2, 0, 3] (from `earns` in `web/lib/config.ts`). Changing tokens:
edit `TOKENS` and `earns` in `web/lib/config.ts` and the pool of each new token in
`web/lib/sonic.ts` (`POOLS`: a Uniswap-v3-style pool against wS or USDC, Shadow CL or Uniswap v3).

## Mechanics (unchanged from ELYSION / CAPITALE)
- **Tax:** 70% buys each district's token for its towers (split by tower count, same value per
  tower), 15% the weekly Race pool (bought in the winner's token after the deadline), 15% ops.
- **Buying ("supply runs"):** min order, max per order, one at a time, ≥10 min apart, 4% check
  against the fee-adjusted reference, 6h pause on rejection, 24h idle rest; anyone may call
  `requestBuy()`; fixed BUY_GAS (4M; a five-token order used 1.7M on a Sonic fork).
- **Towers (ResonanceNFT, "RESONANCE" / TOWER):** 3,000 + the Core #0; mint(district, style,
  inviter, maxPrice); styles 0 Spire, 1 Stack, 2 Dome; plain `_mint` (EIP-7702 smart accounts
  without an NFT receiver can build); burn to dead; sequential numbers; plots nearest the beacon
  first; transferable; invites cosmetic (beacons). On-chain image: the tower at night on the ring
  roads, window bands in the district colour, one floor per level (`ART=true forge test
  --match-contract NFTArt` writes SVGs to art/).
- **Pricing, rewards, height, the Race (street race), settlement, permissions:** as Stockopolis.
- **Any S sent to the vault is tax** (e.g. Sonic's FeeM gas rebates for the city's contracts, if
  Juan registers them on the FeeM dashboard with the vault as recipient).

## Sonic / Bullshot facts (read from Bullshot's app bundle and checked on chain, Dec 2026)
- Sonic: chain 146, RPC https://rpc.soniclabs.com, explorer https://sonicscan.org. S ≈ $0.026
  (Dec 2026). wS 0x039e2fB66102314Ce7b64Ce5Ce3E5183bc94aD38, USDC 0x29219dd400f2Bf60E5a23d13Be72B486D4038894.
- Bullshot launcher 0xa2E7E9560c144bF935F1DD428dc63e7835082A01 (UUPS proxy, owned by Bullshot):
  `launchWithMeta((name, symbol, totalSupply, quote, devBuyQuote, minDevBuyTokens, userSalt,
  maxLaunchFeeWei, feeRecipient), (image, banner, description, website, twitter, telegram))`,
  value = launch fee (0 today) + first buy; event topic 0x61f1…aad3 (topics[1] = token). Bullshot's
  own form always sets feeRecipient = the user's wallet, so `/launch` calls the launcher itself.
- Fee collector 0x4FdaeBB368061714478773A6e9107B223f5e868E (UUPS proxy): holds each launch's v3
  position; `collectAll(token)` (anyone) pays the creator share to the fee recipient (verified on a
  fork: 500 S of buying → 3 wS to a contract recipient; sells pay in the token).
- Uniswap v3 factory 0xcb2436774C3e191c85056d248EF4260ce5f27A9D (Bullshot pools: 1% fee tier).
  Shadow's CL pools (factory 0xcD2d0637c94fe77C2896BbCBB174cefFb08DE6d7) have the same interface
  (slot0, observe, swap + `uniswapV3SwapCallback`). S/USD: Shadow wS/USDC 0x3249…9970 (~$121k).
- Liquidity is thin: deepest wS pools for candidate rewards were WETH ~$44k, stS ~$11k,
  SHADOW ~$6k; most Sonic tokens have under $5k. Keep orders small ($2–$25).
- Only 7 Bullshot launches on Sonic so far (Dec 2026).

## Build order (status)
1. Contracts + tests — done (111 tests incl. fuzz, invariants, NFT art).
2. Price oracle — done: `src/sonic/SonicOracle.sol` (`V3Legs`: token → v3 pool chains to wS;
   30-minute `observe()` TWAP, falls back to 10 / 2 minutes, then spot, for young pools; raises
   each pool's observation cardinality at deploy; `tokenUsd` includes each hop's pool fee).
3. Swap adapter — done: `src/sonic/SonicSwapAdapter.sol` (direct pool swaps with the v3
   callback; native S wrapped first; buying wS is a wrap).
4. Fee relay — done: `src/sonic/BullshotRelay.sol` (deployed first, named at launch, linked once).
5. Fork tests `test/fork/SonicFork.t.sol`: a real Bullshot launch in the fork, prices, buys within
   0.4% of reference, a whole city: `SONIC_RPC=https://rpc.soniclabs.com forge test --match-path
   'test/fork/*' --rpc-url $SONIC_RPC -vv`.
6. Keeper — `keeper/keeper.mjs` (env `RESONANCE_VAULT`, `SONIC_RPC`): collect, settle, buy, pay ops.
7. Frontend — the city drawn in code (`web/lib/world.ts`, PixiJS: ring roads, light trails,
   towers per style and level, comets and pulse waves on a supply run), graphite glass UI,
   preview with sample data, test lab, live mode, `/launch` (14 steps). Rehearsed end to end on an
   anvil fork of Sonic (24 Dec 2026): launch through Bullshot, deploy, link, trade, keeper collect,
   a tower built through the site, keeper buy.
8. Next: Juan picks the five reward tokens; test launch (`TEST-LAUNCH.md`); real launch only with
   his go.

## Toolchain notes (cloud sessions)
- Foundry from npm (`@foundry-rs/forge`, `anvil`, `cast` in /home/user/tools/bin) with the native
  solc 0.8.28 from binaries.soliditylang.org (`. /home/user/tools/env.sh`). OZ v5.4.0 and forge-std
  are submodules. After contract changes: `forge build`, then `node web/scripts/export-contracts.mjs`.
- Anvil's well-known dev accounts have EIP-7702 code on Sonic: in fork rehearsals use an
  impersonated fresh address as the player.
- `npm run build` in `web/` may stop once with a Next.js security-upgrade notice; running it again
  completes. Ask Juan before running Next's upgrade command.
- Playwright screenshots of the map: `--use-angle=swiftshader --enable-unsafe-swiftshader
  --ignore-gpu-blocklist`, wait ~10 s.

## Rules
- Never ask for, print or store private keys or seed phrases. Use a gitignored `.env` or a
  browser/hardware wallet.
- Never deploy to mainnet or send real funds without Juan's explicit confirmation.
- Recommend a professional audit before mainnet; tests do not replace it.
- Invites stay cosmetic. Never add profit-sharing referrals.
- RESONANCE has its own mark; never copy Sonic Labs' logo or brand, and nothing from Sega's
  Sonic the Hedgehog (characters, rings, loops, green hills).
- Never push to `juanantin/elysion`, `juanantin/capitale-volta`, `juanantin/vice` or `juanantin/capitale`.
