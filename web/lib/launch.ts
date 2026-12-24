// The launch, from the founder's own wallet (no keys ever touch this code). Each step is one
// wallet confirmation; progress is remembered in this browser so the page can be closed and
// resumed. $ELYSION (or a test token) is launched first on montramarkets.xyz with the founder's
// wallet as the fee recipient; the last step hands that fee stream to the vault, which is
// irreversible and asks for an explicit confirmation in the UI. Montra moves anything unclaimed
// with the stream, so fees from trading before the handover still reach the city.

import { encodeFunctionData, parseEther, zeroAddress, zeroHash, type Address, type Hex } from "viem";
import { getWalletClient, switchChain } from "@wagmi/core";
import { adapterAbi, nftAbi, oracleAbi, pricingAbi, timelockAbi, vaultAbi } from "./abis";
import { CHAIN, publicClient, wagmiConfig } from "./wagmi";
import { DISTRICTS, EARLY_BIRD_UNITS, EARLY_BIRD_USD, GAME, TICKER, TIERS, TOKENS } from "./config";
import { MONTRA, PLAIN_LEGS, hookAbi, launchTokenAbi, montraLegTokens } from "./montra";

const EARLY_BIRD_SECONDS = 6 * 3600;

export interface LaunchInputs {
  /** $ELYSION (or the test token) address, after launching it on Montra paired with HYPE. */
  elysion: Address | "";
  /** Receives the 15% ops share (a 2-of-3 Safe is recommended). */
  ops: Address | "";
  /** Proposes and executes changes through the timelock (default: the deployer). */
  admin: Address | "";
  /** When building opens (unix seconds); the 6-hour early bird starts here. */
  start: number;
  /** Buy order sizes in USD, converted to HYPE at deploy time. */
  minOrderUsd: number;
  maxOrderUsd: number;
  /** Timelock delay in hours: 48 for the real city; a test city may use 1 to try the last step. */
  timelockHours: number;
}

export interface LaunchState {
  inputs: LaunchInputs;
  poolId?: Hex;
  oracle?: Address;
  adapter?: Address;
  pricing?: Address;
  nft?: Address;
  timelock?: Address;
  vault?: Address;
  linkedPricing?: boolean;
  linkedNft?: boolean;
  pricingToTimelock?: boolean;
  acceptScheduled?: number; // unix time when acceptOwnership was scheduled
  acceptDone?: boolean;
  handedOver?: boolean;
}

const KEY = "elysion.launch";

export const freshLaunch = (admin: Address | "" = ""): LaunchState => ({
  inputs: { elysion: "", ops: "", admin, start: 0, minOrderUsd: 20, maxOrderUsd: 150, timelockHours: 48 },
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

async function call(address: Address, abi: readonly unknown[], functionName: string, args: unknown[] = []) {
  const wc = await wallet();
  const hash = await wc.writeContract({ address, abi, functionName, args, account: wc.account, chain: CHAIN } as never);
  const r = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (r.status !== "success") throw new Error(`${functionName} failed.`);
}

const read = <T>(address: Address, abi: readonly unknown[], functionName: string, args: unknown[] = []) =>
  publicClient.readContract({ address, abi, functionName, args } as never) as Promise<T>;

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

// ─────────── checks on the token's Montra launch ───────────

export interface TokenCheck {
  ok: boolean;
  problems: string[];
  notes: string[];
  poolId: Hex;
  symbol: string;
  recipient: Address;
}

/** Reads the token's Montra pool and checks it is set up the way the city needs. */
export async function checkToken(token: Address, me: Address | null): Promise<TokenCheck> {
  const problems: string[] = [];
  const notes: string[] = [];
  let poolId: Hex;
  try {
    poolId = await read<Hex>(token, launchTokenAbi, "poolId");
  } catch {
    throw new Error("This address is not a token launched on Montra.");
  }
  const [key, quote, recipient, fee, buyFee, symbol, pending] = await Promise.all([
    read<{ hooks: Address }>(MONTRA.hook, hookAbi, "poolKey", [poolId]),
    read<Address>(MONTRA.hook, hookAbi, "quoteOf", [poolId]),
    read<Address>(MONTRA.hook, hookAbi, "recipientOf", [poolId]),
    read<bigint>(MONTRA.hook, hookAbi, "currentFeeRate", [poolId, zeroAddress]),
    read<bigint>(MONTRA.hook, hookAbi, "currentBuyFeeRate", [poolId]),
    read<string>(token, launchTokenAbi, "symbol"),
    read<bigint>(MONTRA.hook, hookAbi, "pendingCreator", [poolId]).catch(() => 0n),
  ]);
  if (!same(key.hooks, MONTRA.hook)) problems.push("Its pool does not use Montra's launch hook.");
  if (quote !== zeroAddress) problems.push(`${symbol} must be paired with HYPE: the city's tax is paid in HYPE.`);
  if (same(recipient, "0x0000000000000000000000000000000000000001")) {
    problems.push("Its fees go to its holders; the city needs them. Launch with the creator route \"Your wallet\".");
  } else if (me && !same(recipient, me)) {
    notes.push(`Its fees go to ${recipient}, not the connected wallet. Connect that wallet for the last step (or it is already a vault).`);
  }
  const pct = (v: bigint) => `${Number(v) / 10_000}%`;
  notes.push(`Pool fee ${pct(fee)}${buyFee > fee ? ` (anti-snipe now: buys pay ${pct(buyFee)})` : ""}. Of it, 0.4% goes to Montra and the rest (less the LP fee past the LP line) is the city tax.`);
  if (pending > 0n) notes.push(`${(Number(pending) / 1e18).toFixed(4)} HYPE of fees already waiting: it moves to the vault with the handover.`);
  return { ok: problems.length === 0, problems, notes, poolId, symbol, recipient };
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
    key: "oracle",
    title: "Price oracle",
    detail: `Keeps 30-minute average prices of ${TICKER}, the five reward tokens, KNTQ and HYPE (from the HYPE/USDC pool). The keeper records prices every run.`,
    done: (s) => !!s.oracle,
    run: async (s) => {
      const { oracleBytecode } = await import("./bytecode");
      const e = s.inputs.elysion as Address;
      const oracle = await deploy(oracleAbi, oracleBytecode, [
        MONTRA.poolManager,
        MONTRA.hook,
        montraLegTokens(e),
        PLAIN_LEGS.tokens,
        PLAIN_LEGS.keys,
        e,
        zeroAddress,
        MONTRA.usdc,
      ]);
      const poolId = await read<Hex>(e, launchTokenAbi, "poolId");
      return { oracle, poolId };
    },
  },
  {
    key: "adapter",
    title: "Swap route",
    detail: "Buys LiquidV, EACCAT and CHAMELEON in their Montra pools, MONTRA and BLOB through KNTQ (HYPE → KNTQ → token).",
    done: (s) => !!s.adapter,
    run: async (s) => {
      const { adapterBytecode } = await import("./bytecode");
      const e = s.inputs.elysion as Address;
      return { adapter: await deploy(adapterAbi, adapterBytecode, [MONTRA.poolManager, MONTRA.hook, montraLegTokens(e), PLAIN_LEGS.tokens, PLAIN_LEGS.keys]) };
    },
  },
  {
    key: "pricing",
    title: "Home prices",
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
    title: "Home NFTs",
    detail: `The ${GAME.name} / HOME collection: 3,000 homes plus the Archon's Hall #0 (minted to this wallet).`,
    done: (s) => !!s.nft,
    run: async (s, me) => {
      const { nftBytecode } = await import("./bytecode");
      return { nft: await deploy(nftAbi, nftBytecode, [s.inputs.elysion, s.pricing, me, DISTRICTS.length]) };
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
    detail: "Holds the city tax, buys the tokens, pays the homes. Owned by the timelock from the start; no withdrawal function.",
    done: (s) => !!s.vault,
    run: async (s) => {
      const { vaultBytecode } = await import("./bytecode");
      const incomeUsd = await read<bigint>(s.oracle!, oracleAbi, "incomeUsd");
      const hypePerUsd = 10n ** 36n / incomeUsd; // HYPE (wei) per $1
      const minOrder = hypePerUsd * BigInt(Math.round(s.inputs.minOrderUsd));
      const maxOrder = hypePerUsd * BigInt(Math.round(s.inputs.maxOrderUsd));
      const vault = await deploy(vaultAbi, vaultBytecode, [
        {
          owner: s.timelock,
          nft: s.nft,
          earlyBirdEnd: BigInt(s.inputs.start + EARLY_BIRD_SECONDS),
          income: zeroAddress,
          hook: MONTRA.hook,
          poolId: s.poolId,
          oracle: s.oracle,
          ops: s.inputs.ops,
          weth: zeroAddress,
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
    title: "Link prices → homes",
    detail: "One-time link so only the home contract can lock in early-bird prices.",
    done: (s) => !!s.linkedPricing,
    run: async (s) => {
      await call(s.pricing!, pricingAbi, "setNft", [s.nft]);
      return { linkedPricing: true };
    },
  },
  {
    key: "linkNft",
    title: "Link homes → vault",
    detail: "One-time link: every new home is registered with the vault for rewards and the Games.",
    done: (s) => !!s.linkedNft,
    run: async (s) => {
      await call(s.nft!, nftAbi, "setVault", [s.vault]);
      return { linkedNft: true };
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
    key: "handover",
    title: "Hand the fee stream to the vault",
    detail: `IRREVERSIBLE. From now on the creator side of every ${TICKER} trade is the city tax; fees already waiting move with it. Only the vault could hand it on again, and it has no function that does.`,
    irreversible: true,
    done: (s) => !!s.handedOver,
    run: async (s) => {
      await call(MONTRA.hook, hookAbi, "updateRecipient", [s.poolId, s.vault]);
      return { handedOver: true };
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
  if (!s.vault || !s.nft || !s.pricing || !s.oracle || !s.timelock || !s.poolId)
    return { ok: false, lines: [{ ok: false, text: "Not all contracts are deployed yet." }] };
  const [vNft, nVault, pNft, vOwner, pOwner, pPending, recipient, elyUsd, hypeUsd, quote, lastPoke, ...tokUsd] = await Promise.all([
    safe(read<Address>(s.vault, vaultAbi, "nft")),
    safe(read<Address>(s.nft, nftAbi, "vault")),
    safe(read<Address>(s.pricing, pricingAbi, "nft")),
    safe(read<Address>(s.vault, vaultAbi, "owner")),
    safe(read<Address>(s.pricing, pricingAbi, "owner")),
    safe(read<Address>(s.pricing, pricingAbi, "pendingOwner")),
    safe(read<Address>(MONTRA.hook, hookAbi, "recipientOf", [s.poolId])),
    safe(read<bigint>(s.oracle, oracleAbi, "elysionUsdSpot")),
    safe(read<bigint>(s.oracle, oracleAbi, "incomeUsd")),
    safe(read<readonly [bigint, bigint]>(s.pricing, pricingAbi, "quote", [1n])),
    safe(read<bigint>(s.oracle, oracleAbi, "lastPoke")),
    ...TOKENS.map((t) => safe(read<bigint>(s.oracle!, oracleAbi, "tokenUsd", [t.tokenAddress]))),
  ]);
  add(same(vNft, s.nft) && same(nVault, s.vault) && same(pNft, s.nft), "Vault, homes and prices are linked to each other.");
  add(same(vOwner, s.timelock), "The vault is owned by the timelock.");
  add(
    same(pOwner, s.timelock) || same(pPending, s.timelock),
    same(pOwner, s.timelock) ? "The prices are owned by the timelock." : "The prices are being handed to the timelock (Finish after the delay).",
  );
  add(same(recipient, s.vault), `${TICKER}'s fee stream on Montra goes to the vault.`);
  const f = (v: bigint | null) => (v ? `$${(Number(v) / 1e18).toPrecision(4)}` : "unavailable");
  add(!!elyUsd && !!hypeUsd && tokUsd.every(Boolean), `Prices: ${TICKER} ${f(elyUsd)}, HYPE ${f(hypeUsd)}, ${TOKENS.map((t, i) => `${t.symbol} ${f(tokUsd[i] as bigint | null)}`).join(", ")}.`);
  const age = lastPoke ? Math.floor(Date.now() / 1000) - Number(lastPoke) : null;
  add(age !== null && age < 30 * 60, age === null ? "The oracle can't be read." : `Prices last recorded ${Math.round(age / 60)} min ago (the keeper should do it every 10 min).`);
  add(!!quote, quote ? `Home #1 costs ${(Number(quote[0]) / 1e18).toLocaleString("en-US", { maximumFractionDigits: 0 })} ${TICKER} ($${Number(quote[1]) / 1e18}).` : "Building is not open yet (it opens at the start time).");
  return { ok: lines.every((l) => l.ok), lines };
}
