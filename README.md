# RESONANCE

Colonies of the ring above Elysium. Burn $RESONANCE (launched on Montra) to found a home in one
of five Greek colonies on the inner surface of an orbital ring: Heliopolis, Astropolis,
Neapolis, Kallipolis or Thalassa. Each colony earns one of Montra's top tokens (MONTRA, EACCAT,
BLOB, CHAMELEON, LiquidV), bought with the tax from every $RESONANCE trade; claiming makes your
home grow a floor. A replica of Stockopolis: see `CLAUDE.md` (brief),
`docs/stockopolis-reference.md` (spec) and `docs/DECISIONS.md`.

The mechanics are CAPITALE's (`juanantin/capitale-volta`), unchanged; the world and interface
are new: a live three.js ring drawn from the chain's state.

## Contracts (`src/`)
| Contract | What it does |
|---|---|
| `ResonanceNFT` | Homes (ERC-721 "HOME"), 3,000 + the Archon's Hall #0, burn-to-found, on-chain painted image |
| `ResonancePricing` | Early bird / tier USD prices, $RESONANCE price rules |
| `ResonanceVault` | Tax split, supply runs, rewards, height, the Games; claims Montra fees and holder rewards |
| `libraries/RomeTime` | Sunday 20:00 Rome deadline with daylight saving |
| `testnet/TestKit` | Test tokens, price feed, swap and a Montra hook stand-in for the test lab |

```sh
forge build
forge test                                          # unit, fuzz, invariant and NFT-art tests
ART=true forge test --match-contract NFTArt         # writes every NFT image to art/
node web/scripts/export-contracts.mjs               # after contract changes
```

## Website (`web/`)
Next.js static export + three.js (`lib/ring.ts`) + wagmi/viem. Preview with sample data; a
hidden test lab (triple-tap the "Sample data" chip) deploys a test ring on Elysium.
```sh
cd web && npm install && npm run dev
```
On Vercel it deploys as-is: `vercel.json` builds `web/` and serves `web/out`.

## Keeper (`keeper/`)
Claims fees and holder rewards, settles the week, starts supply runs, pays ops. Runs from
`.github/workflows/keeper.yml` once a live vault exists (secret `KEEPER_PRIVATE_KEY`).
`DRY_RUN=1 RESONANCE_VAULT=0x… node keeper/keeper.mjs` only reports.

Status: **not audited**. Not deployed. Nothing goes to mainnet without Juan's go; a professional
audit is recommended.
