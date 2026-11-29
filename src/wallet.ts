/** Everything that touches Altana. Owner actions take the owner key; the agent only ever gets a session. */
import {
  createClient,
  deserializeSession,
  serializeSession,
  signerFromPrivateKey,
  signX402Payment,
  checkX402SpendCap,
  type Session,
} from "@altananetwork/sdk";
import { generatePrivateKey } from "viem/accounts";
import type { Hex } from "viem";
import { ATTRIBUTION, NETWORKS, type AllowanceNetwork, type NetworkName } from "./networks.js";
import { encodeEnvelope, patchEnvelope } from "./x402.js";
import type { SignFn } from "./pay.js";
import { readConfig, readSecret, writeConfig, writeSecret, type Config } from "./store.js";
import { DEFAULT_POLICY } from "./policy.js";

const IDENTITY = {
  name: "Allowance",
  description: "Pocket money for AI agents: pays for APIs over x402 from a capped, expiring, revocable Altana wallet.",
  endpoint: "https://github.com/Ritesh-Root/allowance",
};

export function client(net: AllowanceNetwork) {
  return createClient({ chains: [net.altana], appCode: ATTRIBUTION, agentIdentity: IDENTITY });
}

const bigintSafe = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

/** Owner: make a new wallet. Counterfactual: registers with the relay, sends no transaction. */
export async function initWallet(network: NetworkName): Promise<Config> {
  const net = NETWORKS[network];
  const ownerKey = generatePrivateKey();
  const wallet = await client(net).createWallet({ signer: signerFromPrivateKey(ownerKey) });
  writeSecret("owner.key", ownerKey);
  const cfg: Config = { network, wallet: wallet.address as `0x${string}`, policy: DEFAULT_POLICY };
  writeConfig(cfg);
  return cfg;
}

export type GrantOpts = { dailyCapUsd: number; days: number };

/** Owner: authorize a fresh session key with a per-token daily cap and an expiry. One relay tx. */
export async function grant(opts: GrantOpts, onStatus?: (s: string) => void) {
  const cfg = readConfig();
  const net = NETWORKS[cfg.network];
  const c = client(net);
  const owner = signerFromPrivateKey(readSecret("owner.key"));
  const wallet = await c.createWallet({ signer: owner });
  const sessionKey = generatePrivateKey();
  const expiry = Math.floor(Date.now() / 1000) + Math.round(opts.days * 86400);
  const tokens = net.stablecoins.map((s) => s.address);
  const session = await c.grantSession({
    wallet,
    signer: owner,
    sessionSigner: signerFromPrivateKey(sessionKey),
    permissions: {
      spend: net.stablecoins.map((s) => ({ token: s.address, limit: BigInt(Math.round(opts.dailyCapUsd * 10 ** s.decimals)), period: "day" as const })),
    },
    expiry,
    x402Tokens: tokens,
    ...(net.feeToken ? { feeToken: net.feeToken } : {}),
    onStatus: (s) => onStatus?.(s),
  });
  writeSecret("session.key", sessionKey);
  const agentId = session.agentIdentities?.find((a) => a.status === "registered")?.agentId ?? cfg.agentId;
  writeConfig({ ...cfg, session: bigintSafe(serializeSession(session)), sessionExpiry: expiry, agentId, policy: { ...cfg.policy, dailyCapUsd: opts.dailyCapUsd } });
  return { tx: session.transactionHash as string | undefined, expiry, agentId, explorer: session.transactionHash ? net.explorerTx(session.transactionHash) : undefined };
}

/** Owner: kill the session on-chain. */
export async function revoke() {
  const cfg = readConfig();
  if (!cfg.session) throw new Error("No active session to revoke.");
  const net = NETWORKS[cfg.network];
  const c = client(net);
  const owner = signerFromPrivateKey(readSecret("owner.key"));
  const wallet = await c.createWallet({ signer: owner });
  const res = await c.revokeSession({ wallet, signer: owner, session: loadSession(cfg), ...(net.feeToken ? { feeToken: net.feeToken } : {}) });
  writeConfig({ ...cfg, session: undefined, sessionExpiry: undefined });
  const tx = (res as { transactionHash?: string }).transactionHash;
  return { tx, explorer: tx ? net.explorerTx(tx) : undefined };
}

export function loadSession(cfg = readConfig()): Session {
  if (!cfg.session) throw new Error("No session. The owner must run `allowance grant` first.");
  return deserializeSession(cfg.session as Parameters<typeof deserializeSession>[0], signerFromPrivateKey(readSecret("session.key") as Hex));
}

export async function balances(cfg = readConfig()) {
  const net = NETWORKS[cfg.network];
  const b = await client(net).balances({ wallet: cfg.wallet, tokens: net.stablecoins.map((s) => s.address) });
  return {
    native: Number(b.native) / 1e18,
    tokens: net.stablecoins.map((s, i) => {
      const t = b.tokens?.[i];
      return { symbol: s.symbol, amount: t && t.ok ? Number(t.raw) / 10 ** s.decimals : null };
    }),
  };
}

/** The agent's signer: SDK cap check, sign once, put the seller's resource back. */
export function sessionSigner(session: Session): SignFn {
  return async (req, challenge) => {
    const r = { ...req, resource: challenge.resource, x402Version: challenge.x402Version } as Parameters<typeof signX402Payment>[1];
    const cap = await checkX402SpendCap(session, r);
    if (!cap.ok) throw new Error("session spend cap would be exceeded");
    const { payload } = await signX402Payment(session, r, { x402Version: challenge.x402Version });
    return encodeEnvelope(patchEnvelope(payload as unknown as Record<string, unknown>, challenge));
  };
}
