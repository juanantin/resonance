// The launch, from the founder's own wallet (no keys ever touch this code). Each step is one
// wallet confirmation; progress is remembered in this browser so the page can be closed and
// resumed. A Bullshot launch must name its fee recipient up front, before the token (and so the
// vault) exists, so the first step deploys a small relay; the second launches $RESONANCE on
// Bullshot through Bullshot's own launcher with the relay as fee recipient; the rest deploys the
// city, and one step links the relay to the token and the vault for good. Fees from trading
// before that link wait in Bullshot's collector or the relay and reach the vault afterwards.

import { encodeFunctionData, keccak256, parseEther, toHex, zeroAddress, zeroHash, type Address } from "viem";
import { getWalletClient, switchChain } from "@wagmi/core";
import { adapterAbi, nftAbi, oracleAbi, pricingAbi, relayAbi, timelockAbi, vaultAbi } from "./abis";
import { CHAIN, publicClient, wagmiConfig } from "./wagmi";
import { DISTRICTS, EARLY_BIRD_UNITS, EARLY_BIRD_USD, GAME, TICKER, TIERS, TOKENS } from "./config";
import { BULLSHOT_LAUNCHED_TOPIC, SONIC, launcherAbi, legs, uniFactoryAbi } from "./sonic";

const EARLY_BIRD_SECONDS = 6 * 3600;

export interface LaunchInputs {
  /** The token as it appears on Bullshot. */
  tokenName: string;
  tokenSymbol: string;
  /** An image URL (ipfs:// or https://) for the token's logo. */
  image: string;
  description: string;
  website: string;
  twitter: string;
  telegram: string;
  /** Your own first buy in S, in the launch transaction (0 for none). */
  devBuyS: number;
  /** Receives the 15% ops share (a 2-of-3 Safe is recommended). */
  ops: Address | "";
  /** Proposes and executes changes through the timelock (default: the deployer). */
  admin: Address | "";
  /** When building opens (unix seconds); the 6-hour early bird starts here. */
  start: number;
  /** Buy order sizes in USD, converted to S at deploy time. */
  minOrderUsd: number;
  maxOrderUsd: number;
  /** Timelock delay in hours: 48 for the real city; a test city may use 1 to try the last step. */
  timelockHours: number;
}

export interface LaunchState {
  inputs: LaunchInputs;
  relay?: Address;
  resonance?: Address;
  pool?: Address;
  oracle?: Address;
  adapter?: Address;
  pricing?: Address;
  nft?: Address;
  timelock?: Address;
  vault?: Address;
  linkedPricing?: boolean;
  linkedNft?: boolean;
  linkedRelay?: boolean;
  pricingToTimelock?: boolean;
  acceptScheduled?: number; // unix time when acceptOwnership was scheduled
  acceptDone?: boolean;
}

const KEY = "resonance.launch";

export const freshLaunch = (admin: Address | "" = ""): LaunchState => ({
  inputs: {
    tokenName: GAME.name,
    tokenSymbol: GAME.ticker,
    image: "https://www.resonance.city/icon-512.png",
    description: `${GAME.name}: ${GAME.tagline.toLowerCase()}. Build a tower, earn its district's token.`,
    website: "https://www.resonance.city",
    twitter: "",
    telegram: "",
    devBuyS: 0,
    ops: "",
    admin,
    start: 0,
    minOrderUsd: 2,
    maxOrderUsd: 25,
    timelockHours: 48,
  },
});

export function loadLaunch(): LaunchState {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as LaunchState;
      return { ...s, inputs: { ...freshLaunch().inputs, ...s.inputs } };
    }
  } catch {
    /* fresh */
  }
  return freshLaunch();
}

export function saveLaunch(s: LaunchState) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage blocked: the page still works, but cannot resume after a reload */
  }
}

export const delaySeconds = (s: LaunchState) => Math.round(Math.max(0, s.inputs.timelockHours) * 3600);

async function wallet() {
  let wc = await getWalletClient(wagmiConfig);
  if (!wc) throw new Error("Connect your wallet first.");
  if (wc.chain?.id !== CHAIN.id) {
    await switchChain(wagmiConfig, { chainId: CHAIN.id });
    wc = (await getWalletClient(wagmiConfig))!;
  }
  return wc;
}

async function deploy(abi: readonly unknown[], bytecode: `0x${string}`, args: unknown[]): Promise<Address> {
  const wc = await wallet();
  const hash = await wc.deployContract({ abi, bytecode, args, account: wc.account, chain: CHAIN } as never);
  const r = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (r.status !== "success" || !r.contractAddress) throw new Error("Deployment failed.");
  return r.contractAddress;
}

async function call(address: Address, abi: readonly unknown[], functionName: string, args: unknown[] = [], value?: bigint) {
  const wc = await wallet();
  const hash = await wc.writeContract({ address, abi, functionName, args, value, account: wc.account, chain: CHAIN } as never);
  const r = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (r.status !== "success") throw new Error(`${functionName} failed.`);
  return r;
}

const read = <T>(address: Address, abi: readonly unknown[], functionName: string, args: unknown[] = []) =>
  publicClient.readContract({ address, abi, functionName, args } as never) as Promise<T>;

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

function legsOf(s: LaunchState) {
  if (!s.resonance || !s.pool) throw new Error(`Launch ${TICKER} first.`);
  return legs(s.resonance, s.pool);
}

// ─────────── the steps ───────────

export interface Step {
  key: string;
  title: string;
  detail: string;
  irreversible?: boolean;
  done: (s: LaunchState) => boolean;
  run: (s: LaunchState, me: Address) => Promise<Partial<LaunchState>>;
  /** Not available yet (e.g. waiting for the timelock); shows why. */
  blocked?: (s: LaunchState, now: number) => string | null;
}

const usd = (n: number) => parseEther(String(n));

export const STEPS: Step[] = [
  {
    key: "relay",
    title: "Fee relay",
    detail: "The address named as fee recipient at launch. Linked once to the token and the vault later; it has no owner and nothing can redirect the fees after that.",
    done: (s) => !!s.relay,
    run: async () => {
      const { relayBytecode } = await import("./bytecode");
      return { relay: await deploy(relayAbi, relayBytecode, [SONIC.collector, SONIC.ws]) };
    },
  },
  {
    key: "launch",
    title: `Launch ${TICKER} on Bullshot`,
    detail: "Through Bullshot's own launcher: a Bullshot token in a Uniswap v3 pool against wS (1% fee, 0.6% to the creator: the city). The fee recipient is the relay. Real money: this creates the token.",
    irreversible: true,
    done: (s) => !!s.resonance,
    run: async (s) => {
      const i = s.inputs;
      const fee = await read<bigint>(SONIC.launcher, launcherAbi, "launchFeeWei");
      const devBuy = parseEther(String(i.devBuyS || 0));
      const salt = keccak256(toHex(`${i.tokenSymbol}_${Date.now()}_${Math.random()}`));
      const r = await call(
        SONIC.launcher,
        launcherAbi,
        "launchWithMeta",
        [
          {
            name: i.tokenName.trim(),
            symbol: i.tokenSymbol.trim().toUpperCase(),
            totalSupply: parseEther("1000000000"),
            quote: SONIC.ws,
            devBuyQuote: devBuy,
            minDevBuyTokens: 0n,
            userSalt: salt,
            maxLaunchFeeWei: fee,
            feeRecipient: s.relay,
          },
          { image: i.image, banner: "", description: i.description, website: i.website, twitter: i.twitter, telegram: i.telegram },
        ],
        fee + devBuy,
      );
      const log = r.logs.find((l) => same(l.address, SONIC.launcher) && l.topics[0] === BULLSHOT_LAUNCHED_TOPIC);
      if (!log?.topics[1]) throw new Error("Launched, but the token address could not be read from the receipt. Find it on sonicscan and tell Claude.");
      const resonance = `0x${log.topics[1].slice(26)}` as Address;
      const pool = await read<Address>(SONIC.uniFactory, uniFactoryAbi, "getPool", [resonance, SONIC.ws, 10000]);
      return { resonance, pool };
    },
  },
  {
    key: "oracle",
    title: "Price oracle",
    detail: `30-minute average prices straight from the pools: ${TICKER}, the reward tokens, and S in dollars (wS/USDC). No keeper needed for prices.`,
    done: (s) => !!s.oracle,
    run: async (s) => {
      const { oracleBytecode } = await import("./bytecode");
      const l = legsOf(s);
      return { oracle: await deploy(oracleAbi, oracleBytecode, [SONIC.ws, l.tokens, l.pools, s.resonance, SONIC.usdc, 100]) };
    },
  },
  {
    key: "adapter",
    title: "Swap route",
    detail: `Buys ${TOKENS.map((t) => t.token).join(", ")} with S in their Shadow pools (S is simply wrapped).`,
    done: (s) => !!s.adapter,
    run: async (s) => {
      const { adapterBytecode } = await import("./bytecode");
      const l = legsOf(s);
      return { adapter: await deploy(adapterAbi, adapterBytecode, [SONIC.ws, l.tokens, l.pools]) };
    },
  },
  {
    key: "pricing",
    title: "Tower prices",
    detail: `Early bird $${EARLY_BIRD_USD} for 6 hours from the start time, then ${TIERS.map((t) => `$${t.usd}`).join(" / ")}.`,
    done: (s) => !!s.pricing,
    run: async (s, me) => {
      const { pricingBytecode } = await import("./bytecode");
      const pricing = await deploy(pricingAbi, pricingBytecode, [
        me,
        s.oracle,
        BigInt(s.inputs.start),
        BigInt(EARLY_BIRD_UNITS),
        usd(EARLY_BIRD_USD),
        TIERS.map((t) => usd(t.usd)),
      ]);
      return { pricing };
    },
  },
  {
    key: "nft",
    title: "Tower NFTs",
    detail: `The ${GAME.name} collection: 3,000 towers plus the Core #0 (minted to this wallet).`,
    done: (s) => !!s.nft,
    run: async (s, me) => {
      const { nftBytecode } = await import("./bytecode");
      return { nft: await deploy(nftAbi, nftBytecode, [s.resonance, s.pricing, me, DISTRICTS.length]) };
    },
  },
  {
    key: "timelock",
    title: "Timelock",
    detail: "Owns the vault and the prices: any change is public for the delay before it can happen.",
    done: (s) => !!s.timelock,
    run: async (s) => {
      const { timelockBytecode } = await import("./bytecode");
      const admin = s.inputs.admin as Address;
      return { timelock: await deploy(timelockAbi, timelockBytecode, [BigInt(delaySeconds(s)), [admin], [admin], zeroAddress]) };
    },
  },
  {
    key: "vault",
    title: "Vault",
    detail: "Holds the city tax (S), buys the tokens, pays the towers. Owned by the timelock from the start; no withdrawal function.",
    done: (s) => !!s.vault,
    run: async (s) => {
      const { vaultBytecode } = await import("./bytecode");
      const incomeUsd = await read<bigint>(s.oracle!, oracleAbi, "incomeUsd");
      const sPerUsd = 10n ** 36n / incomeUsd; // S (wei) per $1
      const minOrder = sPerUsd * BigInt(Math.round(s.inputs.minOrderUsd));
      const maxOrder = sPerUsd * BigInt(Math.round(s.inputs.maxOrderUsd));
      const vault = await deploy(vaultAbi, vaultBytecode, [
        {
          owner: s.timelock,
          nft: s.nft,
          earlyBirdEnd: BigInt(s.inputs.start + EARLY_BIRD_SECONDS),
          income: zeroAddress, // native S
          collector: s.relay,
          feeToken: s.resonance,
          oracle: s.oracle,
          ops: s.inputs.ops,
          weth: SONIC.ws,
          districts: DISTRICTS.length,
          cityTokens: DISTRICTS.map((d) => d.earns).concat([0, 0, 0, 0, 0]).slice(0, 5),
        },
        TOKENS.map((t) => t.tokenAddress),
        TOKENS.map(() => s.adapter),
        { minOrder, maxOrder, minInterval: 600, rejectPause: 6 * 3600, maxDeviationBps: 400 },
      ]);
      return { vault };
    },
  },
  {
    key: "linkPricing",
    title: "Link prices → towers",
    detail: "One-time link so only the tower contract can lock in early-bird prices.",
    done: (s) => !!s.linkedPricing,
    run: async (s) => {
      await call(s.pricing!, pricingAbi, "setNft", [s.nft]);
      return { linkedPricing: true };
    },
  },
  {
    key: "linkNft",
    title: "Link towers → vault",
    detail: "One-time link: every new tower is registered with the vault for rewards and the Race.",
    done: (s) => !!s.linkedNft,
    run: async (s) => {
      await call(s.nft!, nftAbi, "setVault", [s.vault]);
      return { linkedNft: true };
    },
  },
  {
    key: "linkRelay",
    title: "Link the fee relay → vault",
    detail: `IRREVERSIBLE. From now on the creator side of every ${TICKER} trade is the city tax; fees already waiting reach the vault at the next collection.`,
    irreversible: true,
    done: (s) => !!s.linkedRelay,
    run: async (s) => {
      await call(s.relay!, relayAbi, "link", [s.resonance, s.vault]);
      return { linkedRelay: true };
    },
  },
  {
    key: "pricingOwner",
    title: "Hand prices to the timelock",
    detail: "Starts the ownership transfer of the pricing contract to the timelock.",
    done: (s) => !!s.pricingToTimelock,
    run: async (s) => {
      await call(s.pricing!, pricingAbi, "transferOwnership", [s.timelock]);
      return { pricingToTimelock: true };
    },
  },
  {
    key: "scheduleAccept",
    title: "Schedule the timelock's acceptance",
    detail: "The timelock accepts ownership of the pricing contract, publicly scheduled for the delay from now (needs the admin wallet).",
    done: (s) => !!s.acceptScheduled,
    run: async (s) => {
      const data = encodeFunctionData({ abi: pricingAbi, functionName: "acceptOwnership" });
      await call(s.timelock!, timelockAbi, "schedule", [s.pricing, 0n, data, zeroHash, zeroHash, BigInt(delaySeconds(s))]);
      return { acceptScheduled: Math.floor(Date.now() / 1000) };
    },
  },
  {
    key: "acceptExecute",
    title: "Finish: the timelock takes the prices",
    detail: "Executes the scheduled acceptance once the delay has passed. Until then this wallet still owns the pricing contract.",
    done: (s) => !!s.acceptDone,
    blocked: (s, now) =>
      s.acceptScheduled && now < s.acceptScheduled + delaySeconds(s) + 60
        ? `Available after ${new Date((s.acceptScheduled + delaySeconds(s) + 60) * 1000).toLocaleString()}.`
        : null,
    run: async (s) => {
      const data = encodeFunctionData({ abi: pricingAbi, functionName: "acceptOwnership" });
      await call(s.timelock!, timelockAbi, "execute", [s.pricing, 0n, data, zeroHash, zeroHash]);
      return { acceptDone: true };
    },
  },
];

// ─────────── final check ───────────

export interface Verify {
  ok: boolean;
  lines: { ok: boolean; text: string }[];
}

export async function verifyLaunch(s: LaunchState): Promise<Verify> {
  const lines: Verify["lines"] = [];
  const add = (ok: boolean, text: string) => lines.push({ ok, text });
  const safe = async <T>(p: Promise<T>) => p.catch(() => null);
  if (!s.vault || !s.nft || !s.pricing || !s.oracle || !s.timelock || !s.relay)
    return { ok: false, lines: [{ ok: false, text: "Not all contracts are deployed yet." }] };
  const [vNft, nVault, pNft, vOwner, pOwner, pPending, rVault, rToken, resUsd, sUsd, quote, ...tokUsd] = await Promise.all([
    safe(read<Address>(s.vault, vaultAbi, "nft")),
    safe(read<Address>(s.nft, nftAbi, "vault")),
    safe(read<Address>(s.pricing, pricingAbi, "nft")),
    safe(read<Address>(s.vault, vaultAbi, "owner")),
    safe(read<Address>(s.pricing, pricingAbi, "owner")),
    safe(read<Address>(s.pricing, pricingAbi, "pendingOwner")),
    safe(read<Address>(s.relay, relayAbi, "vault")),
    safe(read<Address>(s.relay, relayAbi, "token")),
    safe(read<bigint>(s.oracle, oracleAbi, "resonanceUsdSpot")),
    safe(read<bigint>(s.oracle, oracleAbi, "incomeUsd")),
    safe(read<readonly [bigint, bigint]>(s.pricing, pricingAbi, "quote", [1n])),
    ...TOKENS.map((t) => safe(read<bigint>(s.oracle!, oracleAbi, "tokenUsd", [t.tokenAddress]))),
  ]);
  add(same(vNft, s.nft) && same(nVault, s.vault) && same(pNft, s.nft), "Vault, towers and prices are linked to each other.");
  add(same(vOwner, s.timelock), "The vault is owned by the timelock.");
  add(
    same(pOwner, s.timelock) || same(pPending, s.timelock),
    same(pOwner, s.timelock) ? "The prices are owned by the timelock." : "The prices are being handed to the timelock (Finish after the delay).",
  );
  add(same(rVault, s.vault) && same(rToken, s.resonance), `${TICKER}'s fee relay passes everything to the vault.`);
  const f = (v: bigint | null) => (v ? `$${(Number(v) / 1e18).toPrecision(4)}` : "unavailable");
  add(!!resUsd && !!sUsd && tokUsd.every(Boolean), `Prices: ${TICKER} ${f(resUsd)}, S ${f(sUsd)}, ${TOKENS.map((t, i) => `${t.token} ${f(tokUsd[i] as bigint | null)}`).join(", ")}.`);
  add(!!quote, quote ? `Tower #1 costs ${(Number(quote[0]) / 1e18).toLocaleString("en-US", { maximumFractionDigits: 0 })} ${TICKER} ($${Number(quote[1]) / 1e18}).` : "Building is not open yet (it opens at the start time).");
  return { ok: lines.every((l) => l.ok), lines };
}
