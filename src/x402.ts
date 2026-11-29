/**
 * x402 wire helpers that do not need a wallet: reading a 402 challenge, choosing what to pay,
 * patching the signed envelope, and reading the settlement receipt.
 */
import { networkToChainId } from "@altananetwork/sdk";
import { findStablecoin, type AllowanceNetwork, type Stablecoin } from "./networks.js";

export type Requirement = {
  scheme: string;
  network: string;
  amount?: string;
  /** x402 v1 name for `amount`. */
  maxAmountRequired?: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds?: number;
  extra?: Record<string, unknown>;
  [k: string]: unknown;
};

export type Challenge = {
  x402Version: number;
  /** Kept verbatim: some sellers (buy) match the envelope's resource field-for-field. */
  resource?: unknown;
  accepts: Requirement[];
  error?: string;
};

export type Choice = { requirement: Requirement; coin: Stablecoin; atomic: bigint; usd: number };

const b64json = (v: string) => JSON.parse(Buffer.from(v, "base64").toString("utf8"));

/** Read a 402 challenge: the v2 PAYMENT-REQUIRED header first, then a v1 JSON body. */
export async function readChallenge(res: Response): Promise<Challenge | undefined> {
  if (res.status !== 402) return undefined;
  const header = res.headers.get("payment-required");
  if (header) {
    const c = b64json(header);
    if (Array.isArray(c?.accepts)) return { x402Version: c.x402Version ?? 2, resource: c.resource, accepts: c.accepts, error: c.error };
  }
  try {
    const c = await res.clone().json();
    if (Array.isArray(c?.accepts)) return { x402Version: c.x402Version ?? 1, resource: c.resource, accepts: c.accepts, error: c.error };
  } catch {
    /* not JSON */
  }
  return undefined;
}

function chainIdOf(network: string): number | undefined {
  try {
    return networkToChainId(network);
  } catch {
    return undefined;
  }
}

/** Pick the cheapest `exact` option on our chain in a USD stablecoin we know. */
export function chooseRequirement(c: Challenge, net: AllowanceNetwork): Choice | undefined {
  const options: Choice[] = [];
  for (const r of c.accepts) {
    if (r.scheme !== "exact" || chainIdOf(r.network) !== net.chainId) continue;
    const coin = findStablecoin(net, r.asset);
    const raw = r.amount ?? r.maxAmountRequired;
    if (!coin || raw === undefined) continue;
    const atomic = BigInt(raw);
    options.push({ requirement: r, coin, atomic, usd: Number(atomic) / 10 ** coin.decimals });
  }
  // Prefer the first stablecoin in our list (USDC) at equal price.
  const rank = (ch: Choice) => net.stablecoins.indexOf(ch.coin);
  options.sort((a, b) => (a.atomic === b.atomic ? rank(a) - rank(b) : a.usd - b.usd));
  return options[0];
}

/**
 * Altana's signer rewrites `resource` (drops serviceName/tags) and adds top-level scheme/network.
 * buy's gateway then answers `no_matching_requirements`. The resource is not covered by the
 * EIP-3009 signature, so we put the seller's object back verbatim. See SPIKE.md gotcha 1.
 */
export function patchEnvelope(payload: Record<string, unknown>, c: Challenge): Record<string, unknown> {
  const out = { ...payload };
  if (c.resource !== undefined) out.resource = c.resource;
  if ((out.x402Version as number) >= 2) {
    delete out.scheme;
    delete out.network;
  }
  return out;
}

export const encodeEnvelope = (p: Record<string, unknown>) => Buffer.from(JSON.stringify(p)).toString("base64");

export type Settlement = { success?: boolean; transaction?: string; network?: string; payer?: string; errorReason?: string };

export function readSettlement(res: Response): Settlement | undefined {
  const h = res.headers.get("payment-response") ?? res.headers.get("x-payment-response");
  if (!h) return undefined;
  try {
    return b64json(h);
  } catch {
    return undefined;
  }
}
