import { createConfig, custom, fallback, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { createPublicClient, defineChain } from "viem";

// Sonic (chain id 146). Gas is paid in S.
// NEXT_PUBLIC_RPC_URL can point at another node (e.g. a local test chain); the id stays 146.
export const sonic = defineChain({
  id: 146,
  name: "Sonic",
  nativeCurrency: { name: "Sonic", symbol: "S", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.soniclabs.com"] } },
  blockExplorers: { default: { name: "SonicScan", url: "https://sonicscan.org" } },
});

// Sonic Labs' public RPC answers browsers (CORS); the player's wallet is the fallback reader.
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://rpc.soniclabs.com";
const BACKUP_RPC = "https://rpc.soniclabs.com";
export const CHAIN = sonic;
export const EXPLORER = "https://sonicscan.org";

type Eip1193 = { request: (a: { method: string; params?: unknown }) => Promise<unknown> };

/** The player's own wallet as a last-resort reader: some browsers (ad-blockers, VPNs, networks)
 *  can't reach the public RPCs, but the wallet extension always reaches its chain. Used only while
 *  the wallet is on Sonic; otherwise it steps aside so the fallback tries the next node. */
const walletReader = custom({
  async request({ method, params }) {
    const eth = typeof window !== "undefined" ? (window as unknown as { ethereum?: Eip1193 }).ethereum : undefined;
    if (!eth) throw new Error("No wallet to read through");
    const id = await eth.request({ method: "eth_chainId" });
    if (Number(id) !== CHAIN.id) throw new Error("Wallet is not on Sonic");
    return eth.request({ method, params });
  },
});

const transport = fallback([
  http(RPC_URL, { batch: { batchSize: 40 }, timeout: 8_000, retryCount: 0 }),
  walletReader,
  http(BACKUP_RPC, { batch: { batchSize: 40 }, timeout: 8_000, retryCount: 0 }),
]);

export const wagmiConfig = createConfig({
  chains: [CHAIN],
  connectors: [injected({ shimDisconnect: true })],
  transports: { [CHAIN.id]: transport },
  ssr: false,
});

export const publicClient = createPublicClient({ chain: CHAIN, transport });
