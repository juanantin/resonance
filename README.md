# RESONANCE

A city on Sonic that runs at the speed of Sonic. Burn $RESONANCE (launched on Bullshot) to build a
tower in one of five districts along the city's sound-wave ring roads: Velocity, Echo, Harmonic,
Pulse or Frequency. Each district earns one token, bought with the tax from every $RESONANCE trade;
claiming makes your tower grow a floor. A replica of Stockopolis: see `CLAUDE.md` (brief),
`docs/stockopolis-reference.md` (spec) and `docs/DECISIONS.md`.

## Contracts (`src/`)
| Contract | What it does |
|---|---|
| `ResonanceNFT` | Towers (ERC-721 "TOWER"), 3,000 + the Core #0, burn-to-build, on-chain image |
| `ResonancePricing` | Early bird / tier USD prices, $RESONANCE price rules |
| `ResonanceVault` | Tax split, supply runs, rewards, height, the Race; collects Bullshot fees |
| `sonic/BullshotRelay` | The fee recipient named at launch; passes every collection to the vault |
| `sonic/SonicOracle` | 30-minute TWAP prices from Uniswap v3 / Shadow pools; S in USD from wS/USDC |
| `sonic/SonicSwapAdapter` | Buys reward tokens with S through those pools |
| `libraries/RomeTime` | Sunday 20:00 Rome deadline with daylight saving |
| `testnet/TestKit` | Test tokens, price feed, swap and a fee-collector stand-in for the test lab |

```sh
forge build
forge test                                          # unit, fuzz, invariant and NFT-art tests
SONIC_RPC=https://rpc.soniclabs.com forge test --match-path 'test/fork/*' --rpc-url $SONIC_RPC -vv
ART=true forge test --match-contract NFTArt         # writes every NFT image to art/
node web/scripts/export-contracts.mjs               # after contract changes
```

## Website (`web/`)
Next.js static export + PixiJS (`lib/world.ts`, the city drawn in code) + wagmi/viem. Preview with
sample data; `/launch` deploys the real city from the founder's wallet. `npm run build` in `web/`.

## Keeper (`keeper/`)
`node keeper.mjs` with `KEEPER_PRIVATE_KEY` (a fresh wallet holding a little S) and `RESONANCE_VAULT`;
`.github/workflows/keeper.yml` runs it.

Contracts are not audited.
