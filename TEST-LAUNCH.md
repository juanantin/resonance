# RESONANCE test launch: checklist

A test launch is a real, small city on Sonic: a throwaway test token launched through Bullshot,
the real contracts, the real keeper and the real site, with small amounts of S. Everything is
done from **your own wallet**; nobody, Claude included, ever needs your private key or seed
phrase. The contracts are **not audited**: only put in what you are happy to lose.

Already checked (24 Dec 2026) on a local copy of live Sonic:
- launch a token through Bullshot's launcher with the city's relay as fee recipient;
- all 14 deploy steps on `/launch`, and "Check everything";
- trading, then the keeper collecting the tax;
- a tower built through the site;
- the keeper buying the district's token.

Swaps fill within 0.4% of the oracle's price.

## Before (once)

1. **Pick the five reward tokens** with Claude. The placeholders are S, USDC, WETH, stS and
   SHADOW: Sonic's pools are small, and these are the deepest.
2. **Wallet on Sonic** (chain 146) with about **300 S** (~$8):
   - gas is tiny;
   - the rest is your first buy and a few test trades.
3. **Ops wallet.** Your own wallet is fine for the test; a 2-of-3 Safe for the real city.
4. **Keeper wallet.** Create a **new, empty** wallet and send it **20 S**.
   - Put its private key in GitHub → `juanantin/resonance` → Settings → Secrets and variables →
     Actions → New repository secret `KEEPER_PRIVATE_KEY`. That secret is the only place the
     key goes.
5. **Website.** Import `juanantin/resonance` in Vercel (root = repo root) so `/launch` is online,
   or ask Claude to run it for you.
6. **Logo.** A square PNG uploaded somewhere public (IPFS or https). You paste its link on the
   launch page.

## Launch day (about 30 minutes)

1. **Open `/launch`** and connect your wallet. Fill in:
   - **name and symbol:** e.g. "Resonance Test" / RTEST;
   - **logo link and description;**
   - **first buy:** e.g. 50 S;
   - **ops wallet;**
   - **building opens:** about 10 minutes from now;
   - **buy sizes:** **2 / 10** USD;
   - **timelock:** **1 hour**.
2. **Press Run on each step in order.** It's about 14 wallet confirmations.
   - *Launch on Bullshot* and *Link the fee relay* are irreversible: type `SEND` to enable each.
   - You can close the page and come back; it remembers where you are.
3. **Press "Check everything".** Every line should show ✓, except "Building is not open yet"
   until the start time.
4. **Send Claude the `REHEARSAL = { … }` snippet** the page shows. Claude puts it in the site;
   the test city opens at `/?city=rehearsal`.
5. **Start the keeper.**
   - GitHub → Settings → Secrets and variables → Actions → *Variables* → `RESONANCE_VAULT` = the
     vault address.
   - Then Actions → *keeper* → *Run workflow* once.
   - For a steady beat, have cron-job.org start it every 10 minutes (see the top of
     `.github/workflows/keeper.yml`).

## What to try

- [ ] Your token shows on pad.bullshot.io (Bullshot indexes launches from its launcher).
- [ ] Build a tower in a few districts.
- [ ] Trade RTEST on Bullshot a few times: *Tax collected* rises after the keeper's next run.
  At 0.6% per trade, $2 of tax needs about $400 of trading.
- [ ] A supply run: comets fly from the Core to the districts, and the Live wire posts it.
- [ ] Phone: open the test city in your wallet app's browser and build a tower.
- [ ] After the 6-hour early bird: claim on *My Towers*. The tokens arrive, and the tower grows
  at $5 claimed.
- [ ] After 1 hour: run *Finish* on `/launch`.

## Good to know

- **Bullshot's launcher and fee collector are upgradeable.** Bullshot can change them; the city
  depends on them paying the fee recipient as they do today.
- **Sonic's pools are small, so buys stay small.** A rejected buy pauses buying for 6 hours and
  keeps the S in the vault.
- **FeeM (optional).** Sonic's Fee Monetization pays apps up to 90% of the gas their contracts
  use. Register the vault and NFT on Sonic's FeeM dashboard with the vault as recipient, and
  that S becomes extra tax.

Claude still recommends a professional audit before real money goes in.
