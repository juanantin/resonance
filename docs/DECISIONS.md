# RESONANCE on Bullshot / Sonic (24 Dec 2026) — this repo

RESONANCE is ELYSION's game (itself CAPITALE's) on a new chain and in a new world. The entries
further down were written for ELYSION and CAPITALE; a bulk rename turned their project names into
"Resonance", so read them as history. These are RESONANCE's own calls:

- Chain: Sonic. Launchpad: Bullshot (Juan). Bullshot on Sonic puts each launch straight into a
  Uniswap v3 pool against wS (1% fee); the creator's 0.6% goes to the `feeRecipient` named at
  launch, collected by anyone with Bullshot's `collectAll(token)`. Checked on a fork: a contract
  can be the recipient.
- A launch needs its fee recipient before the token exists, and the vault needs the token: a
  small `BullshotRelay` is deployed first, named as recipient, then linked once (token, vault) by
  its deployer. No owner, no other function. Bullshot's site form always uses the creator's
  wallet, so `/launch` calls Bullshot's launcher contract directly (same contract, a normal
  Bullshot token).
- Fees arrive in wS (buys) and in $RESONANCE (sells). Income is native S: the vault unwraps wS.
  The $RESONANCE part is burned (selling it would push the price down; holding it would mix it
  with the build burns).
- Prices: Uniswap v3 and Shadow pools keep their own history, so the oracle reads `observe()`
  (30-minute TWAP) instead of ELYSION's keeper-recorded one. S/USD from Shadow's wS/USDC pool
  (USDC = $1). Young pools fall back to 10 / 2 minutes, then spot (only $RESONANCE's own pool
  is young at launch; the build price takes the lower of spot and the average anyway).
- Swaps: one adapter for Uniswap v3 and Shadow CL pools (same swap and callback).
- Reward tokens: PLACEHOLDERS (S, USDC, WETH, stS, SHADOW): Sonic's DEX liquidity is small
  (S ≈ $0.026; most token pools under $5k), and these had the deepest concentrated-liquidity
  pools against wS. Juan picks the final five. Tokenized stocks are not on Sonic (Dec 2026).
- No weekly vote (as ELYSION). Five districts: Velocity, Echo, Harmonic, Pulse, Frequency.
- Buy sizes default to $2 / $25 per order (thin pools).
- NFT mint uses `_mint`, not `_safeMint`: EIP-7702 smart accounts without an ERC-721 receiver
  must still be able to build (found on the fork: anvil's dev accounts are delegated on Sonic).
- Look: a night city drawn in code (no generated sprites): sound-wave ring roads, light trails,
  towers in dark glass with district-colour window bands; graphite glass UI, orange→blue
  gradient, Space Grotesk + Inter. Inspired by Sonic's "speed" theme; never Sonic Labs' logo or
  anything from Sega's Sonic the Hedgehog.

# RESONANCE (27 Nov 2026)

RESONANCE is CAPITALE's game in a new world. Everything below the line was decided for CAPITALE
and still holds; these are the RESONANCE-specific calls.

- **Visual revamp only.** Contracts, tests, keeper and site logic were copied from
  `juanantin/capitale-volta` and renamed (Capitale → Resonance, cities → colonies on screen). No
  mechanic changed. Cities 0-4 → Heliopolis, Astropolis, Neapolis, Kallipolis, Thalassa.
- **Tokens (Juan):** MONTRA, LiquidV, EACCAT, CHAMELEON, BLOB (BLOB replaces NUM). Pairing
  Heliopolis MONTRA, Astropolis EACCAT, Neapolis BLOB, Kallipolis CHAMELEON, Thalassa LiquidV
  (`cityTokens` = [0, 2, 4, 3, 1]); a deploy value, easy to change.
- **Styles:** the same three shapes in every colony — Villa, Tower (observatory dome),
  Temple — because the NFT image and the 3D map draw them. Colonies differ by landmark and accent.
- **NFT:** name "RESONANCE", symbol HOME, "RESONANCE Home #N"; #0 is "The Archon's Hall".
  Attributes: Colony, Style, Level, Invites, Plot, Early bird. The image is drawn on chain.
- **Map placement:** a home's position on the ring is derived from (colony, plot) only, from a
  fixed grid sorted by distance to the landmark; ownership and value never move a home.
- **Income asset:** HYPE, as built and tested. KNTQ is an open question for Juan (CLAUDE.md).
- **Words on screen:** home, found, supply run, the Games, the Oracle, the Laws, Akropolis.

---

# Step 1 decisions (contracts + tests)

Where the Stockopolis white paper is ambiguous, this is how the game reads it (written for CAPITALE).
Change any of these by asking Claude; none is hard to revisit before deployment.

## Contracts
- `ResonancePricing` — USD price per building and tokens to burn. Owner = 48h timelock.
- `ResonanceNFT` — the buildings ("Resonance" / PALAZZO). No owner powers, not upgradeable,
  no royalties. On-chain `tokenURI` (name, simple SVG, district, city, style, level,
  invites, plot, early bird). Enumerable, so wallets can list their buildings on-chain.
- `ResonanceVault` — tax split, buys, dividends, early-bird pool, height, weekly vote,
  street race, settlement. Not upgradeable. Owner = 48h timelock, limited to: oracle,
  swap adapters, buy parameters, ops address.
- `RomeTime` library — "Sunday 20:00 Rome" computed on-chain from the EU daylight-saving
  rule (18:00 UTC in summer, 19:00 UTC in winter). No keeper needed for the schedule.

## Interpretations
- **Early bird**: open 6h from `startTime`. If the 300 sell out sooner, building pauses
  until the 6h are over, then tier 1 opens. Unsold early-bird numbers are sold at tier 1.
- **Early-bird reference price**: drops are followed at once; a rise is adopted only after
  the price has stayed above the reference for 60s, and then at the lowest level seen
  during those 60s. The very first reading uses min(spot, TWAP).
- **Burn rounding**: tokens to burn are rounded up (never below the USD target).
- **Inviter 0 = no inviter** (so the Mayor cannot be named as inviter). Self-invites and
  unknown numbers are ignored, not rejected. Cosmetic only.
- **Buys are synchronous**: `requestBuy()` swaps in the same transaction through a
  whitelisted adapter, so "one order at a time" holds automatically. A fill below the
  oracle reference minus 4% is rejected: the ETH stays in the vault and buying pauses 6h.
  Only the downside is checked (getting more tokens than expected is not rejected).
- **`requestBuy()` never reverts on rules** (paused, too soon, below minimum); it returns
  false and emits `BuySkipped`. It always counts as "activity", which is how anyone
  restarts an idle keeper (`schedulerActive()` is false after 24h without a buy or request).
- **Purchase-time USD value** = ETH spent × ETH/USD at the moment of the buy. This drives
  `pendingUsd(id)` and the building height.
- **Early-bird pool**: residents' 70% of buys during the 6h window. When the window ends
  it is shared among early-bird buildings; if there are none, it goes to everyone.
  The street 15% keeps going to the weekly street pool during early bird.
- **Street ties**: the pool is split per building across all tied districts (a district
  with more buildings takes a larger total share).
- **Nobody to pay** (no buildings yet): residents' tokens wait in `carry`, street pools
  roll over to next week.
- **Settlement** catches up at most 52 missed weeks per call (call again for more).
- **WETH income** can be unwrapped by anyone with `unwrapWeth()`.
- **Ops address** can be changed through the timelock (so funds are not stuck if the
  multisig must be replaced). It only ever receives the 15% ops share.

## Default parameters (to be resized once the real fee income is known)
- Buy minimum 0.1 ETH, maximum 0.6 ETH per order, 10 min between orders,
  4% max deviation, 6h pause after a rejected order.

## Confirmed by Juan (22 Oct 2026)
- $RESONANCE is paired with **ETH** on Stonks Exchange (Stockopolis pairs with BNB); the
  creator fee reaches the vault in ETH.
- All four reward tokens trade on **Uniswap v4** on Base:
  - STOCKIFY (STFY) `0xC6405D7a226e1C18E559Be2F335F74C01Ad07bF5`
  - STONKEX `0x5ab000ff9B9FfE0349CE5ffA5fD86f217C3680F5`
  - DGUY `0xe34356dcd3d7bb991248f322e4ec31b5d60bc54e`
  - TEMU `0x3c573bdd88008c94f025e5023212f28e5f39744c`
  (still to verify on Basescan in step 2: pools, fee tiers, liquidity)

# Preview website (web/) decisions
- Unplugged preview: all numbers are sample data (`web/lib/store.ts`); swapped for live
  contract reads after the Base Sepolia deploy.
- Italy is rebuilt from Natural Earth geodata (`web/scripts/build-italy.mjs`), not the
  generated base map, so the coastline is exact.
- Districts own the land closest to their city. Inside a district, plot 1 is next to the
  city's landmark and plots grow outwards (the contract's plot number decides the spot).
- Height: ground floor + one floor per level above 1 + the style's roof. No cap.
- Art is drawn in code (vector shapes) until Juan's sprites are processed; Vercel runs
  `scripts/fetch-assets.mjs` before each build to download, clean and use them.

# Testnet (Base Sepolia)
- `src/testnet/TestKit.sol` (testnet only, never mainnet): free test $RESONANCE (`faucet()`),
  four test reward tokens, a hand-set price feed and a swap that fills at that price
  (with a "bad fill" switch to exercise the 4% rejection and 6h pause).
- The website's 🧪 Test lab deploys a whole city from the user's own wallet (6 confirmations):
  no private keys anywhere. The city is remembered by its vault address (`?city=0x…`).
- Test buy rules: min 0.001 ETH, max 0.01 ETH per order (real values come later).
- Early bird can be shortened for a test (10 min / 1 h / 6 h) by starting the sale earlier.
- The vault now takes its four swap routes in the constructor (no setAdapter calls at deploy).

# Two districts (Juan, 27 Oct 2026)
- Resonance has **two** districts: STOCKIFY (Milano, gold) and STONKEX (Roma, orange).
  DGUY/Napoli and TEMU/Venezia are dropped everywhere (contracts, tests, website, test lab),
  along with the Vesuvius and Campanile landmarks. This also removes the TEMU trademark risk.
- The NFT and vault take the district count at deploy (1–4), so a future city could be added
  in a new deployment without code changes. Resonance deploys with 2.
- With two cities, the land splits by nearest city: Milano owns the north, Roma the centre,
  the south, Sicily and Sardinia. The Mayor's palazzo stays in Tuscany, between them.
- Votes are now STOCKIFY vs STONKEX; ties (more likely with two) keep the current token.
- The earlier entries above that mention DGUY/TEMU or four tokens are superseded.

# Four cities, two tokens (Juan, 27 Oct 2026; replaces "Two districts" above)
- Four cities are back: Milano, Roma, Napoli, Venezia (with Vesuvius and the Campanile).
- Only two reward tokens: STOCKIFY and STONKEX. **Every city earns both**: the weekly vote
  picks which token the vault buys, and the residents' 70% is shared by all buildings in
  all cities. DGUY and TEMU stay dropped (no TEMU trademark risk).
- Cities and tokens are now independent in the vault: `districts` (cities, 4) and
  `tokenCount` (reward tokens, 2), both fixed at deploy. `votesOf` returns one entry per
  token; `newBuildsOf` one per city.
- The street race is between the four cities; the winning city's buildings share the 15%
  street pool, paid in that week's token.
- Map banners show the city (big) and its palazzi count; the street-race leader gets a
  "LEADING" tag. Token colours: STOCKIFY purple, STONKEX pink.

# Resonance on Volta / Elysium (13 Nov 2026) — this repo
- New instance in `juanantin/resonance-volta`; the Base/STONKEX version stays in `juanantin/resonance`.
- $RESONANCE launches on Volta paired with $VOLTA; the vault holds the creator NFT, so the
  creator share of the swap fee (paid in VOLTA) is the city tax. `collectCreatorFees()` pulls
  it from Volta's FeeEscrow; anyone can call it. The creator NFT can never leave the vault.
- Income is generic (any ERC-20 or the native coin). VOLTA is also a reward token: buying it
  is a 1:1 allocation with no swap, and `heldRewards` keeps tokens owed to buildings apart
  from fresh income. Swaps for SENT/VOID go through whitelisted adapters with an exact
  allowance that is reset after each swap.
- Rewards: VOLTA, SENT, VOID; 4 cities, all earning all three.
- Look: Volta's engraved-banknote style (see CLAUDE.md). The old toy sprites are not used.
- Test mode deploys on Elysium itself (no public testnet; gas costs a little real HYPE),
  with test tokens tVOLTA/tSENT/tVOID/tRESONANCE and a test fee escrow that simulates trading.

# Resonance on Montra (24 Nov 2026) — this repo
- Juan: launch Resonance (not VICE) on Montra, Elysium's launchpad; keep the Volta version as a
  backup (branch `launch-volta`). Remove the Riviera look; follow Montra's design.
- Pair: HYPE (Montra's default). The vault is the pool's fee recipient: `collectCreatorFees()`
  calls Montra's `LaunchHook.claim(poolId, vault)`. Income is native HYPE.
- Five cities (Palermo added) and five tokens, Montra's top five by market cap on 24 Nov 2026
  minus EACCVIDIA (paired with a 3x leveraged NVIDIA token): MONTRA, LiquidV, EACCAT,
  CHAMELEON, NUM. One fixed token per city (Milano LiquidV, Roma MONTRA, Napoli CHAMELEON,
  Venezia EACCAT, Palermo NUM); the weekly vote is removed (Juan's choice).
- Reward tokens that pay their holders (Montra's "holders" route) pay the vault too:
  `claimHolderRewards()` claims that HYPE and it becomes city tax.
- Ported from VICE (launched on Volta, Nov 2026): BUY_GAS fixed gas budget for orders, the
  site's live mode and UX improvements, the keeper. Volta-specific parts (oracle, swap
  adapter, launch wizard, deploy script) still need Montra versions.
