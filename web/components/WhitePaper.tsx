import { DISTRICTS, GAME, TICKER, TOKENS } from "../lib/config";

export default function WhitePaper() {
  const earnsList = DISTRICTS.map((d) => `${d.city} earns ${TOKENS[d.earns].token}`).join(", ");
  return (
    <article className="tab paper">
      <h2>The Laws of {GAME.name}</h2>
      <p className="muted small">Version 0.1 · draft for review</p>

      <h3>1. What is {GAME.name}?</h3>
      <p>
        {GAME.name} is a city-building game on Elysium. On the inner surface of an orbital ring, five colonies grow around
        the Akropolis. You burn {TICKER} to found a {GAME.building}: an NFT that receives a share of every supply run, the
        purchases the ring makes of five of Montra&apos;s top tokens. Each colony earns one token: {earnsList}. Your colony
        also decides where your {GAME.building} stands and which team you are on in the weekly Games.
      </p>

      <h3>2. {TICKER} and the tax</h3>
      <ul>
        <li>{TICKER} launches on Montra, the launchpad on Elysium, in its own Uniswap v4 pool. Its whole supply is locked in that pool as liquidity, for good. Every trade pays the pool&apos;s fee.</li>
        <li>Of that fee, 0.4% of each trade goes to the Montra protocol and the rest (the creator side) goes to whoever the pool names. {TICKER}&apos;s pool names the {GAME.name} vault, so the creator side is the tax. The vault has no function to hand it on.</li>
        <li>Anyone can call collectCreatorFees() to move the tax from Montra into the vault; the keeper does it regularly.</li>
        <li>Some reward tokens pay their holders. The vault holds those tokens for the {GAME.buildings}, so anyone can call claimHolderRewards() to collect that income, which becomes more tax.</li>
        <li>70% of the tax buys each colony&apos;s token for its {GAME.buildings}, 15% goes to the weekly Games, and 15% stays for operations (paid to a 2-of-3 multisig).</li>
      </ul>

      <h3>3. Supply runs</h3>
      <ul>
        <li>A keeper checks the vault regularly. Once a minimum amount is waiting, it buys, capped per order, one order at a time, at least 10 minutes apart. Anything left waits for the next run.</li>
        <li>Each order is split across the five colonies by how many {GAME.buildings} each has, so every {GAME.building} gets the same value. Each colony&apos;s part buys its token on Montra.</li>
        <li>Every swap is checked against the pool&apos;s average price; if a fill is more than 4% worse, the whole order is rejected, the funds stay in the vault and buying pauses for 6 hours.</li>
        <li>An order runs with a fixed gas budget, so nobody can make it fail (and pause buying) by sending too little gas.</li>
        <li>Until the first {GAME.building} exists, the {GAME.buildings}&apos; share simply waits in the vault.</li>
        <li>If nothing is bought for 24 hours, the keeper rests. Anyone can restart it by calling requestBuy().</li>
        <li>Tax that is not spent in a week rolls over to the next.</li>
      </ul>

      <h3>4. Homes</h3>
      <ul>
        <li>3,000 {GAME.buildings} in total. The Archon&apos;s Hall on the Akropolis, No. 0, is minted at launch; it earns nothing.</li>
        <li>To found one: choose a colony ({DISTRICTS.map((d) => d.city).join(", ")}) and one of three styles (villa, tower or temple). Both are permanent. Optionally enter the number of the {GAME.building} that invited you.</li>
        <li>Numbers are sequential across the ring. Within a colony, earlier {GAME.buildings} get the plots nearest its landmark.</li>
        <li>{GAME.name} {GAME.buildings} are normal NFTs: you can sell or transfer them. Unclaimed rewards and height move with the {GAME.building}.</li>
        <li>Invites are decorations only (gold lanterns). There is no referral income.</li>
        <li>When all 3,000 are founded, the ring is complete and founding closes.</li>
      </ul>

      <h3>5. Price</h3>
      <ul>
        <li>Early bird: the first 300 {GAME.buildings} cost $40, for 6 hours from launch. If they sell out early, the next phase opens when the 6 hours end.</li>
        <li>Then: No. 1–800 $52 · No. 801–1,500 $68 · No. 1,501–2,300 $88 · No. 2,301–3,000 $120.</li>
        <li>You pay by burning {TICKER}: tokens burned = USD price ÷ {TICKER} price. Burned tokens go to the dead address forever.</li>
        <li>During early bird the price used follows drops at once and follows rises only after they hold for 60 seconds. Afterwards it is the lower of the spot price and a 30-minute average, so pumping the price never makes founding cheaper.</li>
        <li>You set a maximum burn. If the price moves above it, founding is cancelled.</li>
      </ul>

      <h3>6. Rewards</h3>
      <ul>
        <li>Each colony&apos;s part of a supply run is split equally among that colony&apos;s {GAME.buildings} that exist at that moment.</li>
        <li>Supply runs during the early-bird window go to each colony&apos;s early-bird pool, shared among that colony&apos;s early-bird {GAME.buildings} when the window ends.</li>
        <li>claim / claimMany pays every token your {GAME.buildings} have earned in one transaction. There is no cooldown and rewards never expire. If one token can&apos;t be transferred, it is skipped and stays claimable.</li>
      </ul>

      <h3>7. Height</h3>
      <p>
        A {GAME.building} grows a floor with the total value it has claimed (valued at purchase time): level 1 $0 · 2 $5 · 3 $20
        · 4 $50 · 5 $100, then one more level for every extra $50, with no limit. Height is cosmetic.
      </p>

      <h3>8. The Games</h3>
      <ul>
        <li>The colony with the most new {GAME.buildings} in the week wins the 15% Games pool, shared equally by all its {GAME.buildings}. Tied colonies share it equally per {GAME.building}.</li>
        <li>If nobody founded a {GAME.building} that week, every colony that has {GAME.buildings} shares the pool.</li>
        <li>The week closes every Sunday at 20:00 Rome time. The winner is only known then, so the Games pool waits during the week and is bought in the winning colony&apos;s own token right after.</li>
        <li>After all 3,000 are founded, the Games end and the pool is shared across the whole ring.</li>
      </ul>

      <h3>9. Settlement</h3>
      <p>
        Weeks close automatically: the first founding, supply run or claim after the Sunday deadline settles the past week.
        Anyone can also call settle().
      </p>

      <h3>10. Permissions and safety</h3>
      <ul>
        <li>Anyone: collect fees and holder rewards, trigger supply runs, settle the week, pay out the ops share, restart the keeper.</li>
        <li>Owners: claim for their own {GAME.buildings}.</li>
        <li>Ops multisig (2-of-3): receives the 15% ops share, nothing else.</li>
        <li>No contract has a withdrawal function. Oracle, swap route and buy-rule changes go through a public 48-hour timelock. The NFT and the vault cannot be upgraded.</li>
      </ul>

      <h3>11. Risks</h3>
      <p className="muted">
        Reward tokens can fall in value or become illiquid; Montra&apos;s tokens are young and their pools are small. Smart
        contracts can have bugs, and {GAME.name}&apos;s contracts have not been audited. Prices come from on-chain averages
        that can be wrong in extreme markets. Only use money you can afford to lose.
      </p>

      <h3>12. The world</h3>
      <p className="muted">
        The ring, its colonies and every {GAME.building} are drawn live in your browser from the chain&apos;s state: each{" "}
        {GAME.building} stands on its own plot, in its style, as tall as its level.
      </p>

      {GAME.x && (
        <>
          <h3>13. Follow the ring</h3>
          <p>
            News, weekly results and launch updates: <a href={GAME.x} target="_blank" rel="noreferrer">{GAME.xHandle}</a> on X.
          </p>
        </>
      )}
    </article>
  );
}
